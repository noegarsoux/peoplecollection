import { z } from "zod";
import { ABILITY_KINDS, TYPES, type Analysis } from "./game";
import { lookField, tagsField, TAGS_JSON_SHAPE, TAGS_PROMPT } from "@/src/collections/extract";

// Analyse une photo et renvoie de quoi fabriquer une carte.
// 1. Le SDK Cursor si CURSOR_API_KEY est défini (facturé sur le forfait Cursor du propriétaire de la clé).
// 2. Le AI Gateway de Vercel sinon, ou si Cursor échoue.
// 3. Une carte « de secours » tirée au hasard si aucune IA ne répond, pour ne jamais bloquer une soirée.

const schema = z.object({
  refused: z.boolean().describe("true si la photo ne doit pas devenir une carte (voir règles)"),
  refusalReason: z.string().describe("raison courte en français si refused, sinon chaîne vide"),
  title: z.string().describe("titre de carte drôle et bienveillant, 2 à 5 mots, ex. « Le Roi du Dancefloor »"),
  type: z.enum(TYPES),
  aura: z.number().describe("1 à 10 : énergie et présence qui se dégagent de la photo"),
  bias: z.object({
    pv: z.number().describe("1 à 10 : endurance"),
    atk: z.number().describe("1 à 10 : énergie offensive"),
    def: z.number().describe("1 à 10 : calme, solidité"),
    vit: z.number().describe("1 à 10 : vivacité, mouvement"),
  }),
  abilities: z
    .array(
      z.object({
        name: z.string().describe("nom de capacité inventé, 2 à 4 mots"),
        description: z.string().describe("une phrase drôle, 12 mots max"),
        kind: z.enum(ABILITY_KINDS),
      }),
    )
    .describe("exactement 2 : la première de kind frappe ou drain, la seconde une capacité spéciale"),
  flavor: z.string().describe("texte d'ambiance de carte, 140 caractères max, ton complice"),
  traits: z.array(z.string()).describe("3 détails visibles qui ont inspiré la carte, 3 mots max chacun"),
  tags: tagsField,
  look: lookField,
});

const PROMPT = `Tu es le maître du jeu de « People Collection », un jeu de cartes à collectionner entre amis.
Un joueur vient de prendre en photo un ami (avec son accord) pendant une soirée. Transforme cette photo en carte de jeu.

Types possibles et leur esprit :
- Ambianceur : met le feu, énergie, bras en l'air
- Chill : posé, détendu, canapé
- Stratège : concentré, lunettes, en train d'expliquer quelque chose
- Chaos : imprévisible, grimace, situation absurde
- Danseur : en mouvement, piste de danse
- Charmeur : regard, pose, style soigné
- Gourmand : nourriture ou boisson en main, cuisine
- Nocturne : ambiance sombre, fin de soirée, mystère

Capacités (kind) : frappe (dégâts), zone (touche toute l'équipe adverse), soin, boost (attaque d'équipe), bouclier (défense d'équipe), drain (dégâts + soin), etourdir (dégâts + fait passer un tour).

Règles absolues :
- Base-toi UNIQUEMENT sur ce qui est visible et choisi : tenue, accessoires, pose, expression, geste, décor, lumière, activité.
- Ne juge JAMAIS le physique : pas de remarque sur le corps, le poids, la beauté, l'âge, la couleur de peau, l'origine, le handicap, la santé ou le genre. Les stats ne dépendent jamais de ces éléments.
- Ton drôle, complice et bienveillant : la personne doit rire en voyant sa carte, jamais se sentir moquée.
- Mets refused à true si : la personne semble mineure, il y a de la nudité ou une scène sexuelle, la photo montre une situation humiliante ou de détresse, ou il n'y a aucun être humain visible.
- Tout le texte est en français.

${TAGS_PROMPT}

Réponds uniquement avec l'objet JSON demandé.`;

const jsonShape = `{"refused":boolean,"refusalReason":string,"title":string,"type":${JSON.stringify(TYPES)}[number],"aura":1-10,"bias":{"pv":1-10,"atk":1-10,"def":1-10,"vit":1-10},"abilities":[{"name":string,"description":string,"kind":${JSON.stringify(ABILITY_KINDS)}[number]}] (2 éléments),"flavor":string,"traits":[string,string,string],${TAGS_JSON_SHAPE}}`;

export type AnalyzeResult = { analysis: Analysis; source: "cursor" | "gateway" | "secours"; model?: string };

export async function analyzePhoto(base64: string, mimeType: string): Promise<AnalyzeResult> {
  const errors: string[] = [];
  if (process.env.CURSOR_API_KEY && process.env.AI_PROVIDER !== "gateway") {
    try {
      return await viaCursor(base64, mimeType);
    } catch (e) {
      errors.push(`cursor: ${(e as Error).message}`);
      console.error("[ai] Cursor a échoué", e);
    }
  }
  if (process.env.AI_PROVIDER !== "cursor-only") {
    try {
      return await viaGateway(base64, mimeType);
    } catch (e) {
      errors.push(`gateway: ${(e as Error).message}`);
      console.error("[ai] AI Gateway a échoué", e);
    }
  }
  console.error("[ai] carte de secours", errors);
  return { analysis: fallbackAnalysis(), source: "secours" };
}

function normalize(raw: unknown): Analysis {
  const parsed = schema.parse(raw);
  const clamp = (n: number) => Math.min(10, Math.max(1, Number(n) || 5));
  return {
    ...parsed,
    aura: clamp(parsed.aura),
    bias: { pv: clamp(parsed.bias.pv), atk: clamp(parsed.bias.atk), def: clamp(parsed.bias.def), vit: clamp(parsed.bias.vit) },
    flavor: parsed.flavor.slice(0, 160),
    traits: parsed.traits.slice(0, 3).map((t) => t.slice(0, 30)),
    tags: parsed.tags.slice(0, 6),
    look: parsed.look.slice(0, 120),
  };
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

async function viaCursor(base64: string, mimeType: string): Promise<AnalyzeResult> {
  const { Agent, Cursor } = await import("@cursor/sdk");
  const apiKey = process.env.CURSOR_API_KEY!;
  const model = await pickCursorModel(Cursor, apiKey);
  const { mkdir } = await import("node:fs/promises");
  const cwd = "/tmp/people-collection-agent";
  await mkdir(cwd, { recursive: true });
  const agent = await Agent.create({ apiKey, model: { id: model }, tools: [], local: { cwd } });
  try {
    const run = await agent.send(
      { text: `${PROMPT}\n\nFormat attendu : ${jsonShape}`, images: [{ data: base64, mimeType }] },
      { outputSchema: z.toJSONSchema(schema) as any },
    );
    const result = await withTimeout(run.wait(), 50_000, "Cursor trop lent");
    if (result.status !== "finished" && !result.result && !result.structuredOutput) {
      throw new Error(`run ${result.status}: ${result.error?.message ?? "sans détail"}`);
    }
    const raw = result.structuredOutput ?? extractJson(result.result ?? "");
    return { analysis: normalize(raw), source: "cursor", model };
  } finally {
    try {
      agent.close();
    } catch {}
  }
}

// --- Vercel AI Gateway -----------------------------------------------------

async function viaGateway(base64: string, mimeType: string): Promise<AnalyzeResult> {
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
  return { analysis: normalize(output), source: "gateway", model };
}

// --- Secours ----------------------------------------------------------------

function fallbackAnalysis(): Analysis {
  const r = () => 2 + Math.random() * 7;
  const type = TYPES[Math.floor(Math.random() * TYPES.length)];
  return {
    title: "Mystère de la soirée",
    type,
    aura: 3 + Math.random() * 4,
    bias: { pv: r(), atk: r(), def: r(), vit: r() },
    abilities: [
      { name: "Apparition soudaine", description: "Personne ne sait d'où il sort.", kind: "frappe" },
      { name: "Énigme totale", description: "L'IA n'a rien compris, l'adversaire non plus.", kind: "etourdir" },
    ],
    flavor: "L'IA dormait au moment de la photo. Cette carte garde tout son mystère.",
    traits: ["inconnu", "imprévisible", "flou artistique"],
    tags: [],
    look: "",
  };
}

function withTimeout<T>(p: Promise<T>, ms: number, msg: string): Promise<T> {
  return Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
}
