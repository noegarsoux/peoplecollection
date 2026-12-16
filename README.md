# People Collection

Jeu de cartes à collectionner entre potes : on prend en photo un pote (avec son accord) ou une personne croisée dans la rue (charte à cocher), une IA analyse la photo et génère sa carte (type, rareté, stats, capacités). Collection, combats 3 contre 3, échanges, quêtes, chasse, soirées, classements, groupes privés.

## Stack

- Next.js 16 (App Router) sur Vercel, app web mobile installable (PWA).
- Upstash Redis pour les données, Vercel Blob **privé** pour les photos (servies via `/api/photo/:id` après contrôle d'appartenance au groupe).
- IA : SDK Cursor (`CURSOR_API_KEY`, facturé sur le forfait Cursor) puis Vercel AI Gateway en secours, puis une carte de secours tirée au hasard.

## Arborescence

```
app/
  api/[...path]/route.ts   toutes les routes de la base (auth, groupes, capture, cartes, combat, échanges)
  page.tsx, layout.tsx, globals.css, manifest.ts
components/
  App.tsx                  la coquille : session, groupe courant, cinq onglets, fiche d'une carte
  nav.ts                   carte des écrans (onglets, sections du QG, anciens liens) et `appHref()`
  Quests.tsx, HQ.tsx       onglet Quêtes (progression, chasse, soirée, objectifs) et QG (fil, classements, échanges, soirées, joueurs, réglages)
  CaptureResult.tsx        révélation de la carte puis butin après une capture
  ui.tsx                   composant carte TCard, helpers client (api(), shrinkImage…)
lib/
  game.ts                  CONTRAT PARTAGÉ : types Card, raretés (noms et ordre), types, capacités, progression
  wiring.ts                branchements entre modules : `wireModules()`, appelé en haut de chaque route API
  cards.ts                 `removeCard()` : la seule façon de supprimer une carte, prévient tous les modules
  cleanup.ts               ménage des modules quand un joueur part, qu'un groupe ou un compte est supprimé
  home.ts                  résumé léger pour les pastilles des onglets (`GET /api/home?g=`)
  photos.ts                stockage des photos (Vercel Blob privé, ou disque avec PHOTOS_DIR)
  ai.ts                    analyse photo (Cursor → Gateway → secours)
  db.ts                    client Redis partagé `redis()` + clés `K.*`
  auth.ts                  sessions : `currentUserId()`
src/                       un dossier par module, chacun avec son README
  cardgen/  cards/         génération IA des cartes, rendu des cartes (matières, holo, révélation)
  economy/                 progression : niveaux, éclats, quêtes, succès, saisons, fusion/évolution
  engagement/              chasse : Potédex, dex de la rue, avis de recherche, drôlerie, séries, alertes
  social/                  soirées, classements, marché, profils, vie privée (accord, lien pour la personne photographiée)
  collections/             collections partagées et objectifs de groupe
  battle/                  combat « Baston »
scripts/e2e/               parcours complet à deux joueurs dans un téléphone émulé
```

Alias d'import : `@/` = racine du repo (`@/lib/game`, `@/src/battle/...`).
Une route statique (`app/api/battle/route.ts`) prend le pas sur le catch-all `app/api/[...path]`.

## Navigation

Cinq onglets, dans cet ordre : **Collection · Combat · Photo · Quêtes · QG**. L'adresse d'un écran est `/?g=<groupe>#<onglet>` ou `/?g=<groupe>#qg/<section>` (sections : `fil`, `classements`, `echanges`, `soirees`, `joueurs`, `reglages`). Tout est décrit dans `components/nav.ts`, qui sert aussi aux liens des alertes et des pages hors coquille (`/soiree/{id}`, `/social/profil/{uid}`, `/revendiquer/{token}`, `/retrait`). Les anciens liens (`/social`, `#echanges`, `#groupe`, `?hunt=1`) sont redirigés.

Pour ajouter un écran sans toucher à la barre d'onglets :

- une **tuile dans Quêtes** (`components/Quests.tsx`) pour tout ce qui se joue ou se réclame (progression, chasse, soirée en cours), ou une **section du QG** (`components/nav.ts` puis `components/HQ.tsx`) pour ce qui concerne le groupe ;
- sa **pastille** : un champ de plus dans `lib/home.ts`, protégé par `part()` pour qu'un module en panne ne casse pas les autres ;
- ses **crochets** vers les autres modules dans `lib/wiring.ts`, jamais d'import direct d'un module par un autre ;
- une carte se supprime toujours par `removeCard()` (`lib/cards.ts`), et les noms de rareté viennent de `rarityOf(id)` (`lib/game.ts`).

## Clés Redis

| Clé | Contenu |
|---|---|
| `user:{id}` | `{id, username, passHash, createdAt}` |
| `username:{pseudo en minuscules}` | id utilisateur |
| `user:{id}:groups` | set des groupes |
| `group:{gid}` | `{id, name, code, ownerId, createdAt}` |
| `groupcode:{CODE}` | gid |
| `group:{gid}:members` | hash userId → Member `{coins, elo, films, filmsAt, lastDaily, team[], wins, losses, captures, trades, joinedAt}` |
| `group:{gid}:cards` | zset des ids de cartes (score = createdAt) |
| `card:{cid}` | Card (voir `lib/game.ts`) |
| `group:{gid}:feed` | liste d'événements (150 max) |
| `group:{gid}:trades` | hash tradeId → Trade |
| `group:{gid}:battles` | liste des combats (200 max) |
| `eng:*` | couche d'engagement : Potédex, primes, drôlerie, alertes (voir `src/engagement/README.md`) |
| `col:{gid}:paid:*` | récompenses des collections partagées et objectifs déjà versées (voir `src/collections/README.md`) |

## Combat « Baston » (`src/battle/`)

Combat 3 contre 3 au tour par tour, tours simultanés (capacité, garde ou changement choisis en secret). Moteur pur TypeScript et déterministe (`engine.ts`) : un combat se rejoue à partir de (cartes, seed, actions). Données dans `data/` (47 capacités, 12 statuts, 8 lieux, talents de type), IA à 3 niveaux (`ai.ts`), serveur de matchs (`server/`, clés Redis `baston:*`), routes `app/api/baston/*`, interface `ui/` (hub + arène). Modes : bots, défi fantôme (équipe de défense d'un pote pilotée par l'IA, classé), duel en direct ou par correspondance (classé). Démo sans compte : `/baston/demo`.

```
npm run test:battle   # moteur + serveur
npm run sim:battle    # banc d'équilibrage (taux de victoire par type, rareté, IA)
```

## Lancer en local

```
npm install
cp .env.example .env.local   # remplir KV_REST_API_URL / KV_REST_API_TOKEN au minimum
npm run dev
```

### Tout faire tourner sans Vercel ni Upstash

Pour tester le jeu complet sur sa machine (ou dans une CI), sans aucun compte :

```
npm run dev:redis            # redis-server local + passerelle REST compatible Upstash sur :8079
# .env.local
KV_REST_API_URL=http://127.0.0.1:8079
KV_REST_API_TOKEN=local
SESSION_SECRET=nimporte-quoi
PHOTOS_DIR=.data/photos      # photos sur disque au lieu de Vercel Blob
AI_PROVIDER=cursor-only      # sans CURSOR_API_KEY : carte de secours immédiate, sans appel réseau
npm run dev
```

`scripts/dev-redis.mjs` demande seulement que `redis-server` soit installé. Le stockage des photos passe partout par `lib/photos.ts` (`savePhoto`, `readPhoto`, `deletePhoto`) : c'est le seul endroit qui connaît Vercel Blob.

### Tests

```
npm run test:battle && npm run test:economy && npm run test:engagement
npm run test:cardgen && npm run test:collections && npm run test:social
```

### Parcours de bout en bout (deux joueurs, téléphone émulé)

`scripts/e2e/parcours.mjs` joue une vraie partie à deux dans deux téléphones émulés (Pixel 7, caméra factice) contre le serveur local ci-dessus : inscription, groupe, captures (inconnu, inconnue qui a dit oui, pote, carte en attente d'accord), fiche, équipe, combat contre un bot, duel en direct, échange, marché, soirée, quêtes, chasse, votes, lien pour la personne photographiée, demande de retrait, suppression, navigation. Chaque étape vérifie aussi les données côté serveur (jetons, propriétaires des cartes, clés Redis restantes après une suppression).

```
npm i --no-save playwright && npx playwright install chromium   # une fois, sans toucher au package.json
npm run dev:redis                                               # base vide à chaque lancement
npm run build && npx next start -p 3000                         # avec le .env.local ci-dessus
npm run test:e2e
```

Variables : `E2E_BASE` (adresse du serveur, `http://127.0.0.1:3000` par défaut), `E2E_SUFFIX=2` pour rejouer sur une base déjà remplie (les joueurs s'appellent alors Alice2 et Bob2), `E2E_SKIP="combat|duel"` pour sauter des étapes par leur nom (un passage sans les matchs dure deux minutes), `E2E_SHOTS` pour le dossier des captures d'écran (`.data/e2e/<date-heure>/` par défaut). Le script laisse la base remplie : on peut se connecter ensuite en `Alice` ou `Bob`, mot de passe `secret123`, pour regarder le jeu avec des données.

## Vie privée

Accord obligatoire à la capture, groupes privés, photos privées, suppression par la personne photographiée (si elle est membre), le créateur, le propriétaire ou l'admin ; signalement qui masque la photo immédiatement ; suppression de compte qui efface toutes les cartes où l'on apparaît.
