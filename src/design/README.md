# Direction artistique : un tabloïd people tiré la nuit, au flash

People Collection est le journal à scandale d'une bande de potes. Les joueurs sont les
paparazzis, le groupe est la rédaction, les cartes sont les scoops. Tout ce qui s'affiche
doit pouvoir se lire comme une page de ce journal, ou comme un objet qu'on en découpe.

La planche de style vivante est sur `/lab/design`. Les cartes gardent leur propre identité
dans `src/cards` (la photo au flash, l'éclat, les matières des raretés) : l'interface est le
journal qui les publie, elle ne leur fait jamais concurrence.

## Ce qu'on ne fait pas

- Pas de dégradés décoratifs, pas de violet, pas de verre dépoli, pas d'ombres portées.
- Pas de coins arrondis. Seuls les objets ronds par nature le sont : les cartes, le
  déclencheur, les pastilles de compteur, les boutons radio.
- Pas de boîtes dans des boîtes. On sépare avec des filets, comme une page imprimée.
- Pas d'émojis. Un glyphe plein, un mot en capitales, ou un tampon.
- Pas de barre de progression arrondie. Une échelle graduée, à bouts carrés.
- Pas de bordure colorée à gauche d'un bloc pour faire « alerte ». Un bandeau plein.

## Quatre couleurs

| Rôle | Variable | Valeur | Sert à |
| --- | --- | --- | --- |
| Nuit | `--pc-noir` | `#0d0a09` | Le fond, toujours. |
| Papier | `--pc-papier` | `#f1eadb` | Le texte, et les objets de papier. |
| Flash | `--pc-flash` | `#ffd400` | L'action, la sélection, le gain. |
| Rouge | `--pc-rouge` | `#ff3b2f` | L'alerte, le scoop, la perte, le direct. |

Un gain est jaune, une perte est rouge : il n'y a pas de vert. Les couleurs des huit types
et les matières des raretés appartiennent aux cartes ; on ne les sort que pour parler d'une
carte (une puce de type, l'échelle d'une statistique).

Les composants lisent les rôles (`--pc-fond`, `--pc-texte`, `--pc-texte-2`, `--pc-filet`,
`--pc-filet-fort`, `--pc-accent`, `--pc-alerte`), jamais les couleurs en dur. La classe
`.pc-papier` inverse ces rôles : le bloc devient un objet de papier (reçu, coupon, avis de
recherche, épreuve photo) sans autre changement. `.pc-nuit` fait l'inverse à l'intérieur.

Sur du rouge, un texte de moins de 19 px s'imprime à l'encre noire (contraste AA). Le blanc
n'y est permis qu'en gros titre.

## Trois voix

| Voix | Famille | Variable | Rôle |
| --- | --- | --- | --- |
| Le titre | Archivo 900, largeur 62 %, capitales | `--pc-f-titre` | Ça crie. Titres, boutons, chiffres. |
| La voix | Instrument Serif italique | `--pc-f-voix` | Ça commente. Chapôs, citations, états vides. |
| La donnée | JetBrains Mono, capitales espacées | `--pc-f-data` | Ça constate. Légendes, compteurs, étiquettes. |

Le texte courant est l'Archivo à largeur normale (`--pc-f-texte`). Toute italique est la
serif : `<em>` et `<i>` y passent tout seuls, l'Archivo n'a pas d'italique ici.

Les trois familles sont déclarées une seule fois, dans `fonts.ts`, et posées sur `<html>`.

Corps : une `--pc-t-une`, titre `--pc-t-titre`, intertitre `--pc-t-inter` (25), sous-titre
`--pc-t-sous` (17), texte `--pc-t-corps` (16), petit `--pc-t-petit` (14), voix
`--pc-t-voix` (21), légende `--pc-t-legende` (11), micro `--pc-t-micro` (10).
`h1`, `h2`, `h3` valent titre, intertitre, sous-titre.

## Grille

Pas de 4 px (`--pc-1` à `--pc-16`). Marge de page `--pc-marge` (16 px, 20 px dès 430 px).
Colonne de lecture `--pc-colonne` (640 px). Cible tactile `--pc-touche` (48 px).
Tout est calé à gauche. Une rubrique s'ouvre par un filet gras (`.section-head`).
Un bloc peut sortir de la marge avec `.pc-pleine` ; les rangées qui défilent (`.chips`,
`.pc-rubriques`) et les bandeaux le font seuls, grâce à `--pc-debord`.

## Les motifs

| Motif | Classe | Quand |
| --- | --- | --- |
| Le viseur | `.pc-viseur` | Sélection, cadrage, cible. Quatre équerres, jamais un contour. |
| Le bandeau | `.pc-bandeau`, `.toast` | Une nouvelle, une urgence. Pleine largeur, mot-clé en négatif. |
| Le tampon | `.pc-tampon` | Un verdict (K.O., ENCAISSÉ) ou une réaction (MDR, RIP). |
| L'éclat-prix | `.pc-eclat` | Un gain, une prime, un prix. La pastille dentelée des kiosques. |
| Le papier | `.pc-papier` + `.pc-ticket` | Reçu, coupon, avis de recherche : un objet qu'on tient. |
| La planche-contact | `.pc-planche`, `.pc-vue` | Un album de têtes. Les vues manquantes restent vides. |
| La dépêche | `.pc-depeche` | Le fil du groupe : l'heure, la rubrique, le fait. |
| L'échelle | `.pc-jauge` | Toute mesure : vie, expérience, objectif. |
| La ligne de reçu | `.pc-ligne` | Libellé, points de conduite, montant. |
| Le vide | `.pc-vide` | Une phrase dite à voix basse, une légende. |
| La mise au point | `.loader` | L'attente : le viseur cherche le point. |

L'éclat à quatre branches reste celui des cartes (raretés, monnaie « éclats »). On ne s'en
sert pas pour décorer.

## Le mouvement

On bouge comme un appareil photo, pas comme une appli.

| Image clé | Geste |
| --- | --- |
| `pc-focus-in` | Mise au point : flou puis net. L'entrée par défaut (`.pc-entree`, décalage par `--i`). |
| `pc-lock` | Les équerres se resserrent sur la cible. |
| `pc-stamp` | Le tampon s'abat, écrase, se pose (`.pc-tamponne`). |
| `pc-flash` | Un blanc tombe d'un coup et s'éteint (`.pc-flash`). |
| `pc-bandeau-in` | Le bandeau traverse l'écran. |
| `pc-rideau-in` | La fenêtre monte d'un bloc. |
| `pc-revelateur` | Une photo monte dans le bain. |
| `pc-voyant` | Le voyant du direct : allumé, éteint, sans fondu. |

Durées `--pc-dur-1` (90 ms, réponse au doigt) à `--pc-dur-5` (700 ms, un moment).
Courbes `--pc-ease-out`, `--pc-ease-snap` (obturateur), `--pc-ease-stamp` (tampon),
`--pc-ease-flash`. Un appui passe en négatif d'un coup, sans transition.
`prefers-reduced-motion` coupe tout.

## Les glyphes

`<Icone nom="…" />` (`icons.tsx`) : des silhouettes pleines sur une grille de 24, de la même
famille que les glyphes de type des cartes. Pas d'icônes au trait. Quand un mot suffit, on
écrit le mot : les statuts de combat et les réactions sont des mots, pas des dessins.

## Fichiers

| Fichier | Contenu |
| --- | --- |
| `tokens.css` | Couleurs, rôles, corps, espace, traits, durées, courbes, plans. |
| `base.css` | Éléments nus : titres, liens, champs (des coupons à remplir), cases, curseur. |
| `motion.css` | Images clés et raccourcis de mouvement. |
| `components.css` | Classes historiques rhabillées (`.btn`, `.chip`, `.panel`, `.item`, `.sheet`…) et motifs `.pc-*`. |
| `icons.tsx` | Les glyphes. |
| `ui.tsx` | Les motifs en composants React (`Tampon`, `Bandeau`, `Jauge`, `Vide`, `Rubriques`…). |
| `fonts.ts` | Les trois familles. |
| `lab/` | La planche de style (`/lab/design`). |

`app/globals.css` importe le tout puis pose l'ossature (têtière, ligne de compteurs, barre
du bas) et les écrans du tronc commun.

## Ajouter un écran

1. Partir des classes existantes : `.section-head`, `.list` et `.item`, `.kpis`, `.chips`,
   `.pc-rubriques`, `.btn` (et `.ghost`, `.dark`, `.danger`, `.small`, `.block`).
2. Un titre d'écran est un `h2.pc-titre`, coiffé au besoin d'un `.pc-surtitre`.
3. Un état vide est un `<Vide>`, une attente un `<MiseAuPoint>`.
4. Pas de nouvelle couleur, pas de nouveau rayon. Si un besoin n'entre pas dans les motifs,
   il mérite un nouveau motif ici, pas un style isolé dans un module.
5. Écrire les textes comme un titre de presse : court, au présent, sans point d'exclamation.
   Espace insécable avant `:` `?` `!`, guillemets français.

## Pour le module de sensations (`src/feel`)

Les états propres aux composants (appui, survol, sélection, mise au point) sont ici.
Les éléments gardent leurs classes historiques et portent `data-feel-role` là où le JSX a
été réécrit : `tabs`, `shoot`, `sheet`, `coins`, `films` (avec `data-value` et `data-max`),
`card`, `toast-ok`, `capture-drop`, `capture-result`.
