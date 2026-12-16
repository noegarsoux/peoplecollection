# Cartes : rendu et identité

Tout le rendu visuel des cartes vit dans ce dossier. Aucune dépendance npm : React, CSS Modules, `next/font`.

Atelier de démonstration : `/lab/cartes` (les six raretés, la révélation, les holos, la grille, essai avec sa propre photo).

## Utilisation

```tsx
import { PersonCard } from "@/src/cards/PersonCard";
import { CardReveal } from "@/src/cards/CardReveal";
import { toCardView } from "@/src/cards/adapter";

<PersonCard card={toCardView(card)} />                  // grille : s'incline à la souris
<PersonCard card={toCardView(card)} tilt="full" />      // fiche : doigt et gyroscope
<CardReveal card={toCardView(card)} backdrop />         // révélation après une capture
```

`TCard` (dans `components/ui.tsx`) enveloppe `PersonCard` et garde sa signature `{ card, onClick, selected, size }`.

La carte prend la largeur de son parent. Toutes ses dimensions sont en `cqw`, donc elle se redessine à n'importe quelle taille, et sous 230 px elle passe seule en version compacte.

## Direction artistique

Le fil rouge est la photo au flash en soirée. Le motif signature est **l'éclat** (l'étoile à quatre branches du flash) : logo au dos, pastilles de rareté, particules de la révélation. Le dos de carte est un viseur d'appareil photo.

| Rôle | Police | Usage |
| --- | --- | --- |
| Titres | Archivo variable, largeur 62, graisse 900 | Noms, PV, chiffres, façon affiche de concert |
| Voix | Instrument Serif italique | Titre du personnage, répliques |
| Données | JetBrains Mono | Libellés, numéros de série, légendes |

La rareté ne se lit pas à une couleur de bordure mais à une **matière**, et son nom raconte la notoriété de la personne :

| Id | Nom | Matière |
| --- | --- | --- |
| `commune` | Quidam | Papier mat, encre noire |
| `peu-commune` | Habitué | Carton teinté dans la couleur du type, vernis satiné |
| `rare` | Tête d'affiche | Cadre d'argent brossé, photo irisée |
| `epique` | Icône | Métal teinté, paillettes |
| `legendaire` | Légende | Or, photo pleine carte, rayons |
| `mythique` | Mythe | Noir à liseré prismatique, pleine carte, parallaxe |

`holo` est un axe à part : une nappe prismatique couvre toute la carte, quelle que soit sa rareté.

La couleur du type (`TYPE_INFO`) alimente `--type` ; toutes les nuances en sont dérivées en OKLCH.

## Comment marchent les effets

`useTilt` ne provoque aucun rendu React. Il écrit six variables CSS sur la carte, lissées par un ressort :
`--mx`, `--my` (position de la lumière), `--rx`, `--ry` (rotation), `--hyp`, `--on` (intensité).
Reflets, foil, paillettes et parallaxe sont de simples dégradés CSS qui lisent ces variables.

- Souris : survol. Doigt : glisser sur la carte (mode `full`). Gyroscope : mode `full`.
- Sur iOS, le gyroscope exige un accord demandé depuis un tap : `enableGyro()` est appelé au premier contact avec une carte en mode `full` et au lancement d'une révélation.
- `prefers-reduced-motion` : pas d'inclinaison, révélation réduite au flash.
- Les paillettes : deux trames de grains glissent en sens inverse, seuls les grains qui se croisent s'allument, d'où le scintillement.

## Fichiers

- `PersonCard.tsx`, `PersonCard.module.css` : la carte, ses six matières, son dos.
- `CardReveal.tsx`, `particles.ts`, `sound.ts` : la révélation (aura qui grimpe les raretés, flash, éclats, sons synthétisés).
- `useTilt.ts` : pointeur, doigt, gyroscope.
- `adapter.ts` : `Card` du jeu vers `CardView`.
- `rarity.ts`, `glyphs.tsx`, `fonts.ts`, `types.ts` : noms, matières, pictos des types, polices, contrat.
- `demo/` : l'atelier et ses portraits factices dessinés en SVG.
