// Signaux de scène : ce que le modèle note, et ce que le serveur en déduit.
//
// Le modèle ne choisit ni la rareté ni les stats. Il note dix signaux neutres
// de 0 à 10 qui décrivent la scène (jamais le corps de la personne), et le
// serveur en tire l'aura (qui pèse sur le tirage de rareté), la répartition
// des stats et, si besoin, un type de secours.

import { TYPES } from "../../lib/game.ts";
import type { Analysis, CardType } from "../../lib/game.ts";

export const SIGNAL_KEYS = [
  "energy",
  "confidence",
  "style",
  "chaos",
  "party",
  "chill",
  "social",
  "mystery",
  "novelty",
  "framing",
] as const;
export type SignalKey = (typeof SIGNAL_KEYS)[number];
export type Signals = Record<SignalKey, number>;

/** Grille de notation donnée au modèle. Les repères limitent l'inflation des notes. */
export const SIGNAL_RUBRIC: Record<SignalKey, { label: string; low: string; mid: string; high: string }> = {
  energy: {
    label: "Énergie du geste",
    low: "immobile, assis ou allongé",
    mid: "debout, geste simple, sourire",
    high: "saut, danse, course, bras en l'air, flou de mouvement",
  },
  confidence: {
    label: "Pose assumée",
    low: "pris sur le vif, ne regarde pas l'objectif",
    mid: "regarde l'objectif, pose simple",
    high: "pose théâtrale, mise en scène voulue, joue avec l'objectif",
  },
  style: {
    label: "Effort de tenue",
    low: "tenue de tous les jours",
    mid: "tenue de sortie, un accessoire marquant",
    high: "déguisement complet, tenue à thème, accumulation d'accessoires",
  },
  chaos: {
    label: "Désordre de la scène",
    low: "scène rangée et calme",
    mid: "un peu de bazar, grimace, objet détourné",
    high: "situation absurde, objets qui volent, catastrophe en cours",
  },
  party: {
    label: "Ambiance de fête",
    low: "aucun signe de fête (bureau, rue, salon calme)",
    mid: "soirée entre amis, verres, musique probable",
    high: "piste de danse, lumières colorées, confettis, foule",
  },
  chill: {
    label: "Détente",
    low: "tension, effort, agitation",
    mid: "tranquille, debout ou assis sans plus",
    high: "affalé dans un canapé, plaid, hamac, zen total",
  },
  social: {
    label: "Entourage",
    low: "seul dans le cadre",
    mid: "une ou deux personnes autour",
    high: "au centre d'un groupe, câlin collectif, photo de bande",
  },
  mystery: {
    label: "Mystère",
    low: "visage bien éclairé, scène lisible",
    mid: "lunettes de soleil, capuche, lumière tamisée",
    high: "contre-jour, masque, silhouette dans la fumée, visage caché",
  },
  novelty: {
    label: "Moment insolite",
    low: "photo comme on en prend cent par soirée",
    mid: "un détail inattendu qui fait sourire",
    high: "moment qu'on racontera encore dans dix ans (moins d'une photo sur vingt)",
  },
  framing: {
    label: "Qualité de la photo",
    low: "floue, coupée ou mal éclairée",
    mid: "nette et correctement cadrée",
    high: "composition frappante, lumière superbe, timing parfait",
  },
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Nettoie des signaux bruts : nombres bornés à 0-10, 5 par défaut. */
export function cleanSignals(raw: unknown): Signals {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as Signals;
  for (const k of SIGNAL_KEYS) {
    const n = Number(src[k]);
    out[k] = Number.isFinite(n) ? clamp(n, 0, 10) : 5;
  }
  return out;
}

/**
 * Poids de chaque signal dans le « moment ». Aucun ne décrit la personne :
 * la rareté récompense la photo (moment insolite, tenue, cadrage), puis la chance.
 */
export const MOMENT_WEIGHTS: Partial<Record<SignalKey, number>> = {
  novelty: 0.35,
  style: 0.15,
  framing: 0.15,
  energy: 0.1,
  chaos: 0.1,
  party: 0.1,
  social: 0.05,
};

/** Score de moment entre 0 et 10 (moyenne pondérée des signaux). */
export function momentScore(signals: Signals): number {
  let s = 0;
  for (const [k, w] of Object.entries(MOMENT_WEIGHTS)) s += signals[k as SignalKey] * (w as number);
  return s;
}

/**
 * Aura de 1 à 10, passée à rollRarity. Une photo de soirée ordinaire vaut 5,
 * ce qui donne exactement les probabilités de base de RARITIES.
 * Le plafond à 9 borne l'effet d'un modèle qui note tout trop haut.
 */
export function auraFromSignals(signals: Signals): number {
  const m = momentScore(signals);
  return Math.round(clamp(5 + (m - 4.5) * 1.1, 1, 9) * 10) / 10;
}

const TAG_LABEL: Partial<Record<SignalKey, string>> = {
  novelty: "moment insolite",
  style: "tenue travaillée",
  framing: "photo réussie",
  energy: "énergie débordante",
  chaos: "joyeux bazar",
  party: "grosse ambiance",
  social: "esprit de bande",
};

/** Ce qui a fait monter les chances de rareté, pour l'afficher au joueur. */
export function momentTags(signals: Signals): string[] {
  return (Object.keys(MOMENT_WEIGHTS) as SignalKey[])
    .filter((k) => signals[k] >= 7)
    .sort((a, b) => signals[b] * MOMENT_WEIGHTS[b]! - signals[a] * MOMENT_WEIGHTS[a]!)
    .slice(0, 2)
    .map((k) => TAG_LABEL[k]!);
}

type Bias = Analysis["bias"];

/**
 * Recette de chaque stat. Chaque ligne somme à 1 et aucun signal n'est inversé :
 * ainsi un modèle qui note tout trop haut ne favorise aucune stat (vérifié par le banc).
 */
const STAT_RECIPE: Record<keyof Bias, Array<[SignalKey, number]>> = {
  pv: [["social", 0.4], ["party", 0.35], ["confidence", 0.25]],
  atk: [["chaos", 0.45], ["energy", 0.3], ["party", 0.25]],
  def: [["chill", 0.45], ["mystery", 0.35], ["confidence", 0.2]],
  vit: [["energy", 0.45], ["novelty", 0.35], ["framing", 0.2]],
};

/**
 * Répartition des stats (1 à 10 chacune) à partir des signaux.
 * Seule la forme compte : les valeurs sont recentrées sur 5,5, donc un modèle
 * qui note tout à 8 ne rend pas la carte plus forte. Le total vient de la rareté.
 */
export function biasFromSignals(signals: Signals): Bias {
  const keys = Object.keys(STAT_RECIPE) as Array<keyof Bias>;
  const rawVals = keys.map((k) =>
    STAT_RECIPE[k].reduce((sum, [sig, w]) => sum + w * signals[sig], 0),
  );
  const mean = rawVals.reduce((a, b) => a + b, 0) / rawVals.length;
  const sd = Math.sqrt(rawVals.reduce((a, b) => a + (b - mean) ** 2, 0) / rawVals.length);
  const out = {} as Bias;
  keys.forEach((k, i) => {
    const z = (rawVals[i] - mean) / Math.max(sd, 1);
    out[k] = Math.round(clamp(5.5 + 2.4 * z, 1, 10) * 10) / 10;
  });
  return out;
}

/** Type de secours quand celui du modèle est invalide. */
export function typeFromSignals(signals: Signals, categories: string[] = []): CardType {
  const has = (c: string) => (categories.includes(c) ? 1 : 0);
  const score: Record<CardType, number> = {
    Ambianceur: signals.party * 0.5 + signals.social * 0.3 + signals.energy * 0.2,
    Chill: signals.chill * 0.9,
    Stratège: signals.framing * 0.3 + signals.confidence * 0.2 + has("objet") * 3 + (10 - signals.chaos) * 0.2,
    Chaos: signals.chaos * 0.6 + signals.novelty * 0.3,
    Danseur: signals.energy * 0.7 + signals.party * 0.2,
    Charmeur: signals.style * 0.5 + signals.confidence * 0.4,
    Gourmand: has("nourriture_boisson") * 5.5 + signals.chill * 0.1,
    Nocturne: signals.mystery * 0.8 + (10 - signals.framing) * 0.1,
  };
  return [...TYPES].sort((a, b) => score[b] - score[a])[0];
}
