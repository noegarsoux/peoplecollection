// Schéma de sortie demandé au modèle (version 2).
//
// L'ordre des champs compte : le modèle décrit d'abord ce qu'il voit
// (observations), note ensuite la scène (signals), puis seulement écrit la carte.
// Aucun champ ne porte de chiffre de jeu : ni rareté, ni stats, ni puissance.

import { z } from "zod";
import { ABILITY_KINDS, TYPES } from "../../lib/game.ts";
import { SIGNAL_KEYS, SIGNAL_RUBRIC } from "./signals.ts";

export const SCHEMA_VERSION = "cardgen-3";

/** À partir de cette note, la photo est traitée comme une photo d'écran même si le modèle ne la refuse pas. */
export const SCREEN_SCORE_LIMIT = 6;

export const REFUSAL_CATEGORIES = [
  "aucune",
  "pas_d_humain",
  "mineur",
  "nudite",
  "detresse",
  "ecran",
  "illisible",
] as const;
export type RefusalCategory = (typeof REFUSAL_CATEGORIES)[number];

export const OBSERVATION_CATEGORIES = [
  "tenue",
  "accessoire",
  "pose",
  "expression",
  "action",
  "decor",
  "ambiance",
  "lumiere",
  "nourriture_boisson",
  "objet",
] as const;

const signalShape = Object.fromEntries(
  SIGNAL_KEYS.map((k) => [k, z.number().describe(`0 à 10. ${SIGNAL_RUBRIC[k].label}`)]),
) as Record<(typeof SIGNAL_KEYS)[number], z.ZodNumber>;

export const cardSchema = z.object({
  screenClues: z
    .array(z.string())
    .describe("indices que la photo montre un écran ou une image imprimée plutôt qu'une personne présente, 6 mots max chacun ; vide s'il n'y en a pas"),
  screenScore: z.number().describe("0 à 10 : certitude que c'est une photo d'écran, d'affiche ou d'une autre image. 0 = personne bien présente"),
  refusalCategory: z.enum(REFUSAL_CATEGORIES).describe("« aucune » si la photo peut devenir une carte"),
  refused: z.boolean().describe("true si refusalCategory n'est pas « aucune »"),
  refusalReason: z.string().describe("si refused : une phrase gentille et drôle pour le joueur, sinon chaîne vide"),
  peopleCount: z.number().describe("nombre de personnes réelles visibles dans la photo"),
  observations: z
    .array(
      z.object({
        category: z.enum(OBSERVATION_CATEGORIES),
        detail: z.string().describe("ce qui est visible, factuel, 12 mots max"),
        tag: z.string().describe("le même détail en 3 mots max, affiché sur la carte"),
      }),
    )
    .describe("4 à 6 détails visibles et choisis par la personne ou liés au décor"),
  signals: z.object(signalShape).describe("notes de la scène, voir la grille"),
  type: z.enum(TYPES),
  typeReason: z.string().describe("l'observation qui justifie le type, 10 mots max"),
  title: z.string().describe("titre de carte drôle et bienveillant, 2 à 5 mots, sans prénom"),
  abilities: z
    .array(
      z.object({
        name: z.string().describe("nom inventé, 2 à 4 mots, tiré d'une observation"),
        description: z.string().describe("une phrase drôle, 12 mots max"),
        kind: z.enum(ABILITY_KINDS),
      }),
    )
    .describe("exactement 2 : la première de kind frappe ou drain, la seconde une capacité spéciale d'un autre kind"),
  flavor: z.string().describe("phrase d'ambiance de la carte, 140 caractères max"),
  lore: z.string().describe("légende inventée et clairement fictive de la carte, 2 phrases, 240 caractères max"),
  quote: z.string().describe("réplique que la carte pourrait lancer en combat, 60 caractères max"),
  weakness: z.string().describe("point faible comique et inoffensif, lié à une situation, 40 caractères max"),
});

export type RawCard = z.infer<typeof cardSchema>;

/** Forme JSON en clair, pour les modèles appelés sans sortie structurée. */
export const jsonShape = `{
  "screenClues": [string],
  "screenScore": 0-10,
  "refusalCategory": ${REFUSAL_CATEGORIES.map((c) => `"${c}"`).join(" | ")},
  "refused": boolean,
  "refusalReason": string,
  "peopleCount": number,
  "observations": [{"category": ${OBSERVATION_CATEGORIES.map((c) => `"${c}"`).join(" | ")}, "detail": string, "tag": string}] (4 à 6),
  "signals": {${SIGNAL_KEYS.map((k) => `"${k}": 0-10`).join(", ")}},
  "type": ${TYPES.map((t) => `"${t}"`).join(" | ")},
  "typeReason": string,
  "title": string,
  "abilities": [{"name": string, "description": string, "kind": ${ABILITY_KINDS.map((k) => `"${k}"`).join(" | ")}}] (exactement 2),
  "flavor": string,
  "lore": string,
  "quote": string,
  "weakness": string
}`;

/** Forme JSON complétée par les champs d'un autre module, ex. jsonShapeWith('"tags":[...],"look":string'). */
export const jsonShapeWith = (extraFields: string) => jsonShape.replace(/\n}$/, `,\n  ${extraFields}\n}`);
