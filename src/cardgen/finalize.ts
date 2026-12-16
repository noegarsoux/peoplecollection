// Transforme la réponse brute du modèle en Analysis, la forme attendue par lib/game.ts.
//
// Rien de ce que le modèle écrit n'est pris tel quel :
// - les chiffres (aura, bias) sont recalculés à partir des signaux ;
// - les textes sont nettoyés, filtrés, et remplacés par un texte de secours au besoin ;
// - un refus est appliqué même si le modèle se contredit (zéro personne mais refused à false).

import { ABILITY_KINDS, TYPES } from "../../lib/game.ts";
import type { AbilityKind, Analysis, CardType } from "../../lib/game.ts";
import { FALLBACK_STRANGER, FALLBACK_TEXT, REFUSAL_MESSAGE, REFUSAL_MESSAGE_STRANGER } from "./fallback.ts";
import type { SubjectKind, Tone } from "./prompt.ts";
import { isClean as isCleanFor, tidy } from "./safety.ts";
import { OBSERVATION_CATEGORIES, REFUSAL_CATEGORIES, SCREEN_SCORE_LIMIT } from "./schema.ts";
import type { RefusalCategory } from "./schema.ts";
import { auraFromSignals, biasFromSignals, cleanSignals, momentTags, typeFromSignals } from "./signals.ts";
import type { Signals } from "./signals.ts";

export type CardAnalysis = Analysis & {
  lore: string;
  quote: string;
  weakness: string;
  typeReason: string;
  /** Ce qui a fait monter les chances de rareté (« moment insolite », « tenue travaillée »). */
  momentTags: string[];
  signals: Signals;
  /** Champs du module collections, relus par le filtre : tags bruts {facet, value} et description de la tenue. */
  tags: { facet: string; value: string }[];
  look: string;
  refusalCategory: RefusalCategory;
  /** Champs remplacés par un texte de secours (absents ou bloqués par le filtre). */
  replacedFields: string[];
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const BASIC_KINDS: AbilityKind[] = ["frappe", "drain"];

export function finalizeAnalysis(raw: unknown, tone: Tone = "noir", subject: SubjectKind = "pote"): CardAnalysis {
  const stranger = subject === "inconnu";
  // Une personne inconnue n'a rien accepté : filtre le plus strict, quel que soit le ton demandé.
  const isClean = (t: string) => isCleanFor(t, stranger ? "inconnu" : tone);
  const r = obj(raw);
  // Réponse inexploitable : on lève une erreur pour que l'appelant essaie le fournisseur suivant.
  if (r.signals === undefined && r.title === undefined && r.refused === undefined && r.refusalCategory === undefined && r.screenScore === undefined) {
    throw new Error("réponse du modèle inexploitable : ni signaux, ni titre, ni refus");
  }
  const signals = cleanSignals(r.signals);
  const observations = (Array.isArray(r.observations) ? r.observations : [])
    .map(obj)
    .filter((o) => (OBSERVATION_CATEGORIES as readonly string[]).includes(String(o.category)));
  const categories = observations.map((o) => String(o.category));

  // --- Refus -----------------------------------------------------------------
  let refusalCategory: RefusalCategory = (REFUSAL_CATEGORIES as readonly string[]).includes(String(r.refusalCategory))
    ? (r.refusalCategory as RefusalCategory)
    : "aucune";
  const noPeople = typeof r.peopleCount === "number" && r.peopleCount <= 0;
  // Triche : photo d'écran, d'affiche ou d'une autre image. La note du modèle suffit, même sans refus explicite.
  const screenScore = Number(r.screenScore);
  if (refusalCategory === "aucune" && Number.isFinite(screenScore) && screenScore >= SCREEN_SCORE_LIMIT) refusalCategory = "ecran";
  if (refusalCategory === "aucune" && noPeople) refusalCategory = "pas_d_humain";
  // Refus sans catégorie reconnue : on ne sait pas pourquoi, on reste sur un message neutre.
  if (refusalCategory === "aucune" && r.refused === true) refusalCategory = "pas_d_humain";
  const refused = refusalCategory !== "aucune";

  const type: CardType = (TYPES as readonly string[]).includes(String(r.type))
    ? (r.type as CardType)
    : typeFromSignals(signals, categories);
  const fb = (stranger ? FALLBACK_STRANGER : FALLBACK_TEXT)[type];
  const replacedFields: string[] = [];

  /** Texte nettoyé, ou texte de secours s'il est vide ou bloqué par le filtre. */
  const text = (field: string, value: unknown, max: number, fallback: string): string => {
    const t = tidy(value, max);
    if (t.length >= 2 && isClean(t)) return t;
    if (!refused) replacedFields.push(field);
    return fallback;
  };

  if (refused) {
    const key = refusalCategory as Exclude<RefusalCategory, "aucune">;
    const reason = tidy(r.refusalReason, 140);
    // Pour les refus sensibles, le message est toujours le nôtre : aucun commentaire sur la personne.
    const sensitive = key === "mineur" || key === "nudite" || key === "detresse";
    if (key === "ecran") console.warn("[cardgen] photo d'écran refusée", { screenScore: r.screenScore, screenClues: r.screenClues });
    return {
      refused: true,
      refusalCategory,
      refusalReason: stranger ? REFUSAL_MESSAGE_STRANGER[key] : !sensitive && reason.length >= 2 && isClean(reason) ? reason : REFUSAL_MESSAGE[key],
      title: fb.title,
      type,
      aura: 1,
      bias: { pv: 5, atk: 5, def: 5, vit: 5 },
      abilities: fb.abilities.map((a) => ({ ...a })),
      flavor: "",
      traits: [],
      lore: "",
      quote: "",
      weakness: "",
      typeReason: "",
      momentTags: [],
      tags: [],
      look: "",
      signals,
      replacedFields,
    };
  }

  // --- Capacités ---------------------------------------------------------------
  const rawAbilities = (Array.isArray(r.abilities) ? r.abilities : []).map(obj);
  const abilities = [0, 1].map((i) => {
    const a = rawAbilities[i] ?? {};
    const f = fb.abilities[i];
    const name = tidy(a.name, 32);
    const description = tidy(a.description, 120);
    const kindOk = (ABILITY_KINDS as readonly string[]).includes(String(a.kind));
    let kind: AbilityKind = kindOk ? (a.kind as AbilityKind) : f.kind;
    if (i === 0 && !BASIC_KINDS.includes(kind)) kind = "frappe";
    // Nom et description vont ensemble : si l'un tombe, on remplace les deux pour rester cohérent.
    if (name.length < 2 || description.length < 2 || !isClean(name) || !isClean(description)) {
      replacedFields.push(`abilities[${i}]`);
      return { name: f.name, description: f.description, kind: i === 0 ? f.kind : kind };
    }
    return { name, description, kind };
  });

  const traits = observations
    .map((o) => tidy(o.tag, 30))
    .filter((t) => t.length >= 2 && isClean(t))
    .slice(0, 3);

  return {
    refused: false,
    refusalCategory: "aucune",
    refusalReason: "",
    title: text("title", r.title, 40, fb.title),
    type,
    aura: auraFromSignals(signals),
    bias: biasFromSignals(signals),
    abilities,
    flavor: text("flavor", r.flavor, 160, fb.flavor),
    traits,
    lore: text("lore", r.lore, 260, fb.lore),
    quote: text("quote", r.quote, 80, fb.quote),
    weakness: text("weakness", r.weakness, 60, fb.weakness),
    typeReason: (() => {
      const t = tidy(r.typeReason, 80);
      return t.length >= 2 && isClean(t) ? t : "";
    })(),
    momentTags: momentTags(signals),
    tags: (Array.isArray(r.tags) ? r.tags : [])
      .map(obj)
      .map((t) => ({ facet: tidy(t.facet, 20), value: tidy(t.value, 30) }))
      .filter((t) => t.facet.length >= 2 && t.value.length >= 2 && isClean(t.value))
      .slice(0, 6),
    look: (() => {
      const t = tidy(r.look, 120);
      return isClean(t) ? t : "";
    })(),
    signals,
    replacedFields,
  };
}
