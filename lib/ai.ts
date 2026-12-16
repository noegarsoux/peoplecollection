import { z } from "zod";
import { TYPES, type Analysis } from "./game";
import { buildCardPrompt, cardSchema, finalizeAnalysis, jsonShapeWith, type SubjectKind, type Tone } from "../src/cardgen/index.ts";
import { lookField, tagsField, TAGS_JSON_SHAPE, TAGS_PROMPT } from "../src/collections/extract";

// Analyse une photo et renvoie de quoi fabriquer une carte.
// 1. Le SDK Cursor si CURSOR_API_KEY est défini (facturé sur le forfait Cursor du propriétaire de la clé).
// 2. Le AI Gateway de Vercel sinon, ou si Cursor échoue.
// 3. Une carte « de secours » tirée au hasard si aucune IA ne répond, pour ne jamais bloquer une soirée.

// Le prompt, le schéma de sortie et le passage au format du jeu vivent dans src/cardgen.
// Le modèle décrit la scène et écrit les textes ; les chiffres sont calculés par finalizeAnalysis.
// Les collections partagées (src/collections) ajoutent deux champs : tags et look.
const schema = cardSchema.extend({ tags: tagsField, look: lookField });
const jsonShape = jsonShapeWith(TAGS_JSON_SHAPE.replace(/^,/, ""));

export type AnalyzeResult = { analysis: Analysis; source: "cursor" | "gateway" | "secours"; model?: string };

// tone : « sans_pitie » seulement si la personne photographiée l'a activé sur son compte.
// subject : « inconnu » pour une personne croisée dehors, qui reçoit toujours le ton sans moquerie.
export async function analyzePhoto(base64: string, mimeType: string, tone: Tone = "noir", subject: SubjectKind = "pote"): Promise<AnalyzeResult> {
  const errors: string[] = [];
  if (process.env.CURSOR_API_KEY && process.env.AI_PROVIDER !== "gateway") {
    try {
      return await viaCursor(base64, mimeType, tone, subject);
    } catch (e) {
      errors.push(`cursor: ${(e as Error).message}`);
      console.error("[ai] Cursor a échoué", e);
    }
  }
  if (process.env.AI_PROVIDER !== "cursor-only") {
    try {
      return await viaGateway(base64, mimeType, tone, subject);
    } catch (e) {
      errors.push(`gateway: ${(e as Error).message}`);
      console.error("[ai] AI Gateway a échoué", e);
    }
  }
  console.error("[ai] carte de secours", errors);
  return { analysis: fallbackAnalysis(subject), source: "secours" };
}

function normalize(raw: unknown, tone: Tone, subject: SubjectKind): Analysis {
  const analysis = finalizeAnalysis(raw, tone, subject);
  if (analysis.replacedFields.length) console.warn("[ai] textes remplacés par le filtre", analysis.replacedFields);
  return analysis;
}

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("pas de JSON dans la réponse");
  return JSON.parse(text.slice(start, end + 1));
}

// --- Cursor ---------------------------------------------------------------

let cachedCursorModel: string | null = null;

async function pickCursorModel(Cursor: any, apiKey: string): Promise<string> {
  if (process.env.CURSOR_MODEL) return process.env.CURSOR_MODEL;
  if (cachedCursorModel) return cachedCursorModel;
  const models: { id: string; displayName?: string }[] = await Cursor.models.list({ apiKey });
  const ids = models.map((m) => m.id);
  const prefs = [/sonnet/i, /claude/i, /gpt-5/i, /gpt/i, /gemini/i];
  cachedCursorModel = prefs.map((re) => ids.find((id) => re.test(id))).find(Boolean) ?? ids[0];
  if (!cachedCursorModel) throw new Error("aucun modèle disponible sur ce compte Cursor");
  return cachedCursorModel;
}

async function viaCursor(base64: string, mimeType: string, tone: Tone, subject: SubjectKind): Promise<AnalyzeResult> {
  const PROMPT = buildCardPrompt(tone, subject, [TAGS_PROMPT]);
  // Sur Vercel, seul /tmp est inscriptible : le SDK range son état dans $HOME/.cursor.
  if (process.env.VERCEL || !process.env.HOME) process.env.HOME = "/tmp";
  const { Agent, Cursor } = await import("@cursor/sdk");
  const apiKey = process.env.CURSOR_API_KEY!;
  const model = await pickCursorModel(Cursor, apiKey);
  const { mkdir } = await import("node:fs/promises");
  const cwd = "/tmp/people-collection-agent";
  await mkdir(cwd, { recursive: true });
  const agent = await Agent.create({ apiKey, model: { id: model }, tools: [], local: { cwd } });
  try {
    const run = await agent.send(
      { text: `${PROMPT}\n\nFormat attendu :\n${jsonShape}`, images: [{ data: base64, mimeType }] },
      { outputSchema: z.toJSONSchema(schema) as any },
    );
    const result = await withTimeout(run.wait(), 50_000, "Cursor trop lent");
    if (result.status !== "finished" && !result.result && !result.structuredOutput) {
      throw new Error(`run ${result.status}: ${result.error?.message ?? "sans détail"}`);
    }
    const raw = result.structuredOutput ?? extractJson(result.result ?? "");
    return { analysis: normalize(raw, tone, subject), source: "cursor", model };
  } finally {
    try {
      agent.close();
    } catch {}
  }
}

// --- Vercel AI Gateway -----------------------------------------------------

async function viaGateway(base64: string, mimeType: string, tone: Tone, subject: SubjectKind): Promise<AnalyzeResult> {
  const PROMPT = buildCardPrompt(tone, subject, [TAGS_PROMPT]);
  const { generateText, Output } = await import("ai");
  const model = process.env.GATEWAY_MODEL || "anthropic/claude-sonnet-5.5";
  const { output } = await withTimeout(
    generateText({
      model,
      output: Output.object({ schema }),
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            { type: "image", image: base64, mediaType: mimeType },
          ],
        },
      ],
    }),
    45_000,
    "AI Gateway trop lent",
  );
  return { analysis: normalize(output, tone, subject), source: "gateway", model };
}

// --- Secours ----------------------------------------------------------------

// Aucune IA n'a répondu : on tire un type et des signaux au hasard, et on laisse src/cardgen
// habiller la carte avec ses textes de secours (un jeu de textes par type, version sans moquerie
// pour une personne inconnue). Résultat : huit cartes de secours différentes au lieu d'une seule.
function fallbackAnalysis(subject: SubjectKind = "pote"): Analysis {
  const type = TYPES[Math.floor(Math.random() * TYPES.length)];
  const note = () => Math.round(2 + Math.random() * 6);
  const signals = Object.fromEntries(["energy", "confidence", "style", "chaos", "party", "chill", "social", "mystery", "novelty", "framing"].map((k) => [k, note()]));
  try {
    return finalizeAnalysis({ type, signals, peopleCount: 1, refused: false }, "noir", subject);
  } catch (e) {
    console.error("[ai] carte de secours minimale", e);
    const r = () => 2 + Math.random() * 7;
    return {
      title: "Mystère de la soirée",
      type,
      aura: 3 + Math.random() * 4,
      bias: { pv: r(), atk: r(), def: r(), vit: r() },
      abilities: [
        { name: "Apparition soudaine", description: "Personne ne sait d'où sort cette carte.", kind: "frappe" },
        { name: "Énigme totale", description: "L'IA n'a rien compris, l'adversaire non plus.", kind: "etourdir" },
      ],
      flavor: "L'IA dormait au moment de la photo. Cette carte garde tout son mystère.",
      traits: ["inconnu", "imprévisible", "flou artistique"],
    };
  }
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}
