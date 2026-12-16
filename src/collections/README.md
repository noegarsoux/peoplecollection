# Collections partagées et objectifs de groupe (`src/collections`)

Quand plusieurs personnes, capturées par plusieurs joueurs, partagent un même trait visible (un métier, une action, une tenue, un lieu, un objet), le jeu ouvre automatiquement une **collection partagée** que tout le groupe complète ensemble : « Les Barmen », « Les Lunettes de soleil en intérieur », « Ceux qui ont fusionné avec le canapé »… Chaque semaine, trois **objectifs coopératifs** demandent au groupe réuni d'atteindre X personnes différentes d'une action, d'un type de carte ou d'un trait.

`npm run test:collections` lance les tests.

## Tags

À la génération, l'IA renvoie en plus `tags` (3 à 6 `{facet, value}`) et `look` (tenue et accessoires en 6 à 12 mots). Le schéma et le texte du prompt sont dans `extract.ts`, branchés dans `lib/ai.ts`.

`normalize.ts` ramène tout au vocabulaire de `taxonomy.ts` (≈ 60 tags avec synonymes, noms de collection et sous-titres en humour noir, plus 8 combinaisons). Pour `metier` et `lieu`, seul le vocabulaire est accepté (pas de métier deviné, pas de nom de rue, d'enseigne ou de ville qui permettrait de retrouver un inconnu). Pour `action`, `tenue` et `objet`, ce qui n'y est pas devient un tag libre « facette:slug » (collection « Le Club « poncho » »), sauf s'il touche au corps, au visage, aux cheveux, à l'âge, à l'origine, au genre ou à la santé : ces tags sont jetés. Pour les anciennes cartes sans tags, on les devine dans leurs `traits`.

## On compte des personnes, pas des photos

Deux cartes sont la même personne si (`engine.ts`, `resolvePersons`) :

1. elles taguent le même membre du groupe ;
2. elles ont le même surnom (accents et casse ignorés), sauf si elles taguent deux membres différents ;
3. la carte porte `samePersonAs`. À la capture, `prepareCard` (`dedupe.ts`) compare la tenue décrite (`look`) avec les cartes du même joueur des 6 dernières heures : même tenue à 60 % ou plus, c'est la même personne prise sous un autre angle.

En plus, un joueur ne peut apporter que **3 personnes sans compte par jour** (inconnus de la rue, potes non tagués) dans une même collection ou un même objectif. Taguer le membre photographié lève la limite. Aucune donnée biométrique : seulement le tag, le surnom, l'heure et la tenue.

La carte en double reste dans la collection du joueur et s'affiche dans la collection partagée, elle ne fait juste pas avancer le compteur. L'écran de capture le dit.

## Règles (tout est dans `config.ts`)

| | |
|---|---|
| Ouverture | 3 personnes distinctes, capturées par au moins 2 joueurs. À 2 personnes, la collection est « bientôt ». |
| Paliers | Ouverte (3), Bronze (5), Argent (8), Or (12). Chaque contributeur touche 20 / 40 / 80 / 150 jetons, celui qui fait passer le palier +50 %. |
| Complète | Tous les membres du groupe sont dedans (groupes de 4 et plus) : 250 jetons par contributeur. |
| Objectifs | 3 par semaine (lundi 6h → lundi 6h, Paris) : une action, un type de carte, un trait. Cible = nombre de membres, entre 4 et 10. Atteint : 60 jetons pour **tout le groupe**, +15 par personne apportée. |

Les récompenses sont versées une seule fois (drapeau Redis `SET NX` par palier ou objectif), à la capture et à l'ouverture de l'écran. Ça rattrape aussi les anciennes cartes au premier passage (annonces regroupées dans le fil au-delà de 3).

## Intégration

- `lib/game.ts` : `Card.tags`, `Card.look`, `Card.samePersonAs`, `Analysis.tags`, `Analysis.look`.
- `POST capture` : `normalizeTags(analysis.tags)`, `prepareCard` avant l'enregistrement, `sync` après. La réponse contient `collections` (notes à afficher). Protégé : une erreur du module ne casse jamais une capture.
- `GET /api/collections?g=` : collections ouvertes, « bientôt », objectifs, règles.
- Écran : `ui/SharedCollections.tsx`, en haut de l'onglet Collection.
- `bridges.ts` : `setCollectionsEconomyHook` (kinds `collection.tier` et `goal.completed`, idempotents par id) et `setCollectionsNotifyHook` (push), à brancher quand l'économie et l'engagement sont sur main.

## Fusion avec la PR #1 (src/cardgen)

`finalizeAnalysis` y renvoie déjà `tags` et `look` (relus par le filtre). Dans `lib/ai.ts`, garder la version de la PR #1 et ajouter :

- `const schema = cardSchema.extend({ tags: tagsField, look: lookField })` ;
- `buildCardPrompt(tone, subject, [TAGS_PROMPT])` dans `viaCursor` et `viaGateway` ;
- `jsonShapeWith(TAGS_JSON_SHAPE.replace(/^,/, ""))` à la place de `jsonShape`.

## Clés Redis

| Clé | Contenu |
|---|---|
| `col:{gid}:paid:{collection}:t{n}` | palier n payé |
| `col:{gid}:paid:{collection}:complete` | complétion payée |
| `col:{gid}:paid:goal:{semaine}:{trait}` | objectif payé |
