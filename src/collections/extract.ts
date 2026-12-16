// Ce que l'IA doit extraire à la génération pour les collections partagées.
// À brancher dans le schéma et le prompt de génération (lib/ai.ts aujourd'hui, src/cardgen demain).
import { z } from "zod";
import { FACETS, TAGS } from "./taxonomy";

export const tagsField = z
  .array(z.object({ facet: z.enum(FACETS), value: z.string() }))
  .describe("3 à 6 tags visibles sur la photo pour les collections du groupe (voir la liste)");

export const lookField = z
  .string()
  .describe("tenue et accessoires de la personne principale, 6 à 12 mots, couleurs comprises, rien sur le corps ni le visage");

const byFacet = (f: string) =>
  TAGS.filter((t) => t.facet === f)
    .map((t) => t.id.split(":")[1])
    .join(", ");

export const TAGS_PROMPT = `Tags de collection (champ tags) : 3 à 6 éléments {facet, value} qui décrivent ce qui est VISIBLE et CHOISI.
Facettes : metier (rôle ou uniforme visible), action (ce que la personne fait), tenue (vêtement ou accessoire porté), lieu (où la scène se passe), objet (ce qu'elle tient ou ce qui l'accompagne).
Utilise de préférence ces valeurs exactes :
- metier : ${byFacet("metier")}
- action : ${byFacet("action")}
- tenue : ${byFacet("tenue")}
- lieu : ${byFacet("lieu")}
- objet : ${byFacet("objet")}
Pour metier et lieu, uniquement les valeurs ci-dessus. metier : seulement un uniforme ou un rôle visible sur la photo, jamais un métier deviné. lieu : un type de lieu, jamais un nom de rue, d'enseigne, de bar ou de ville.
Pour action, tenue et objet, si rien ne correspond, écris une valeur courte en français (1 à 3 mots, au singulier, sans article).
Jamais de tag sur le corps, le visage, les cheveux, l'âge, l'origine, le genre ou la santé.
Champ look : la tenue et les accessoires de la personne principale en 6 à 12 mots (ex. « chemise hawaïenne bleue, casquette rouge, sac banane »), sans rien sur le corps ni le visage. Il sert à repérer deux photos de la même personne.`;

export const TAGS_JSON_SHAPE = `"tags":[{"facet":${JSON.stringify(FACETS)}[number],"value":string}] (3 à 6),"look":string`;
