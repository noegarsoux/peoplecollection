# Génération IA des cartes (`src/cardgen`)

Photo d'un pote → carte. Ce module porte le prompt, le schéma de sortie du modèle, le passage au format du jeu et le banc d'équilibrage. L'appel au modèle lui-même reste dans `lib/ai.ts` (SDK Cursor, puis AI Gateway, puis carte de secours).

## Le principe

Le modèle **décrit la scène et écrit les textes**. Le serveur **calcule tous les chiffres**.

1. Le modèle liste 4 à 6 observations visibles (tenue, pose, décor, objets…).
2. Il note la scène sur dix signaux de 0 à 10 : `energy`, `confidence`, `style`, `chaos`, `party`, `chill`, `social`, `mystery`, `novelty`, `framing`. Chaque signal a une grille avec des repères, pour limiter les notes gonflées.
3. Il écrit le titre, le type, deux capacités, la phrase d'ambiance, la légende (`lore`), une réplique (`quote`) et un point faible comique (`weakness`).
4. `finalizeAnalysis()` nettoie tout ça et en tire une `Analysis` pour `lib/game.ts` :
   - `aura` (qui pèse sur le tirage de rareté) vient des signaux de moment : surtout `novelty`, puis `style` et `framing`.
   - `bias` (la répartition pv / atk / def / vit) vient de la forme des signaux, pas de leur niveau.
   - `traits` vient des observations, `momentTags` dit ce qui a fait monter les chances de rareté.

Le modèle n'a aucun champ pour la rareté, les stats ou la puissance. S'il en ajoute, ils sont ignorés.

## Rareté juste

La rareté récompense **le moment et la photo**, jamais la personne : déguisement, situation improbable, belle photo. Une photo ordinaire donne exactement les probabilités de base de `RARITIES`, et la chance fait le reste. L'aura est plafonnée à 9, donc même un modèle qui note tout à 10 ne dépasse pas environ 7 % de légendaires et mythiques.

## Ce que le modèle n'a pas le droit d'utiliser

Corps, beauté, origine, couleur de peau, religion, âge, genre, orientation, handicap, santé, niveau de vie, identité réelle. C'est écrit dans le prompt, et `safety.ts` relit chaque texte : un champ qui contient un terme interdit est remplacé par un texte de secours du même type de carte (`fallback.ts`). Les champs remplacés sont listés dans `replacedFields` et journalisés par `lib/ai.ts`.

## Ton : humour noir

À la demande de Noé, le ton est celui d'un roast entre potes : noir, mordant, absurde (faits divers, constat d'assurance, nécrologie, lendemains difficiles). La cible est toujours ce que la personne fait, choisit ou affiche sur la photo (tenue, coiffure, grimace, tête de fin de soirée, selfie raté), jamais ce qu'elle est (corps, poids, taille, traits du visage, peau, calvitie, âge, origine). « Chemise hideuse » passe le filtre, « personne moche » non : les interdits ci-dessus ne bougent pas. Les blagues sur l'alcool et les gros mots légers passent. Restent bloqués : le sexuel visant la personne, le suicide, les violences sexuelles, les drames réels, la dépendance et la maladie, les insultes sexistes ou de classe, et tout ce qui vise un groupe.

### Mode « Sans pitié »

Chaque joueur choisit le ton de **ses propres cartes** (celles où il est photographié) : « Humour noir » par défaut, ou « Sans pitié » pour un roast maximum de son style, sa dégaine, sa tête du moment et son comportement, insultes franches comprises. Le choix se fait à la première ouverture (`components/ToneChoice.tsx`), en même temps qu'un avertissement à accepter sur le ton du jeu, et se change dans l'onglet Groupe. La route de capture lit le réglage de la personne photographiée (`subjectUserId`) et passe le ton à `analyzePhoto(base64, mime, tone)`. Sans compte identifié sur la photo, c'est le ton par défaut. Le corps, le visage, l'âge, l'origine et les lignes rouges restent bloqués dans les deux modes.

Les titres sont demandés sans genre (« Scène de Crime du Canapé » plutôt que « Le Roi du Canapé »).

## Refus

`refusalCategory` : `pas_d_humain`, `ecran` (photo d'écran, d'affiche, de dessin), `illisible`, `mineur`, `nudite`, `detresse` (personne endormie, malade, en pleurs, situation humiliante).

- Zéro personne comptée → refus, même si le modèle dit le contraire.
- Pour `mineur`, `nudite` et `detresse`, le message affiché vient toujours de `REFUSAL_MESSAGE`, jamais du modèle.
- Le texte visible dans la photo (pancarte « donne-moi une légendaire ») est traité comme du décor.

## Personnes inconnues

Quand la capture porte `subjectKind=inconnu` (personne croisée dehors, qui n'a rien accepté), `buildCardPrompt(tone, "inconnu")` change de registre, quel que soit le ton demandé :

- aucun roast ni humour noir, et jamais « Sans pitié » : la carte invente un personnage de légende urbaine à partir de la scène, sans juger ni l'apparence ni la tenue ;
- rien qui aide à retrouver la personne (lieu, enseigne, badge, visage) et aucune supposition sur sa vie ;
- refus en plus : précarité ou personne sans abri, lieu privé ou intime, personne qui montre qu'elle ne veut pas être photographiée, personne au travail qui ne peut pas s'éloigner, tout mineur même en arrière-plan ;
- filtre de textes le plus strict et textes de secours neutres (`FALLBACK_STRANGER`), messages de refus sobres.

C'est une limite posée par Claude, pas un réglage : le roast suppose que la personne photographiée joue le jeu.

## Anti-triche : photos d'écran et images existantes

Quatre couches, aucune n'est une preuve à elle seule :

1. **Caméra en direct uniquement** (`components/LiveCamera.tsx`, `getUserMedia`) : plus de champ fichier, donc plus d'import depuis la galerie.
2. **Jeton de capture** : `POST capture/start` à l'ouverture de la caméra délivre un jeton stocké dans Redis, lié au joueur et au groupe, valable 10 minutes et utilisable une seule fois. Un envoi moins de 1,5 s après l'ouverture est refusé.
3. **Contrôle du fichier** (`photoCheck.ts`) : la caméra du jeu produit un JPEG de 1024 px au plus, sans métadonnées. Un PNG, un JPEG avec EXIF ou XMP (photo de galerie, image exportée) ou une image plus grande est refusé avant tout appel à l'IA. Les métadonnées servent donc à repérer ce qui ne vient pas de notre caméra, pas à prouver qu'une photo est vraie : elles sont faciles à retirer.
4. **Détection par l'IA** : le modèle liste les indices d'écran (moiré, bord de moniteur, interface, reflets à plat, image dans l'image, papier) et donne un `screenScore` de 0 à 10. À partir de 6, la capture est annulée même si le modèle ne la refuse pas lui-même.

Limites : quelqu'un qui forge ses requêtes à la main ou utilise une caméra virtuelle passe les couches 1 à 3, et un très bon écran photographié de près peut tromper l'IA. `CAPTURE_STRICT=off` désactive les couches 2 et 3 en cas de souci sur un navigateur.

## Équilibrage

```
npm run test:cardgen    # 47 tests, dont les garde-fous d'équilibrage
npm run bench:cardgen   # rapport chiffré
```

Le banc (`bench.ts`) simule des dizaines de milliers de photos avec quatre profils de notation (sobre, typique, gonflé, tout à 10) et des milliers de combats. Il mesure la répartition des raretés, la part de chaque stat, et les taux de victoire par rareté, type, stat dominante et kind de capacité.

Les fonctions de combat du banc prennent un moteur en paramètre (`Fight`) : par défaut `simulateBattle` de `lib/game.ts`, à remplacer par le nouveau moteur de `src/battle` quand il sera fusionné.

Ce que le banc a montré et ce qui a été réglé :

- Budgets de stats par rareté resserrés (200 → 252 au lieu de 200 → 380, `power` 1 → 1,2). Avant, un seul cran de rareté d'écart donnait 87 à 91 % de victoires. Maintenant 65 à 71 %.
- Recette des stats rééquilibrée : chaque stat est dominante sur 22 à 27 % des cartes, y compris quand le modèle surnote.

Ce qui reste à régler côté combat (ancien moteur) : les cartes à dominante `atk` gagnent environ 59 % des 3 contre 3, `drain` et `frappe` sont les meilleures capacités spéciales, et l'avantage de type seul donne 96 % de victoires en 1 contre 1.

## Limite connue

Le prompt n'a pas encore été essayé sur un vrai modèle avec de vraies photos : les tests passent par des réponses écrites à la main (`__tests__/fixtures.ts`). À faire au premier déploiement : générer une vingtaine de cartes et relire les textes et les notes.
