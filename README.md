# People Collection

Jeu de cartes à collectionner entre potes : on prend un ami en photo (avec son accord), une IA analyse la photo et génère sa carte (type, rareté, stats, capacités). Collection, combats 3 contre 3, échanges, classement, groupes privés.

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
  App.tsx                  l'interface (onglets Collection, Combat, Photo, Échanges, Groupe)
  ui.tsx                   composant carte TCard, helpers client (api(), shrinkImage…)
lib/
  game.ts                  CONTRAT PARTAGÉ : types Card, raretés, types, capacités, progression, moteur de combat
  ai.ts                    analyse photo (Cursor → Gateway → secours)
  db.ts                    client Redis partagé `redis()` + clés `K.*`
  auth.ts                  sessions : `currentUserId()`
src/                       modules des fils parallèles (src/battle, src/cardgen, src/social…)
  economy/                 progression : niveaux, éclats, quêtes, succès, saisons, fusion/évolution (voir src/economy/README.md)
  minigames/               L'Arrière-salle : mini-jeux, paris, Arène, tournois, duels sur un téléphone (voir src/minigames/README.md)
```

Alias d'import : `@/` = racine du repo (`@/lib/game`, `@/src/battle/...`).
Une route statique (`app/api/battle/route.ts`) prend le pas sur le catch-all `app/api/[...path]`.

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
| `mg:{gid}:*` | mini-jeux : parties, paris, tournois, classements, carte de fidélité (voir `src/minigames/README.md`) |

## Combat « Baston » (`src/battle/`)

Combat 3 contre 3 au tour par tour, tours simultanés (capacité, garde ou changement choisis en secret). Moteur pur TypeScript et déterministe (`engine.ts`) : un combat se rejoue à partir de (cartes, seed, actions). Données dans `data/` (47 capacités, 12 statuts, 8 lieux, talents de type), IA à 3 niveaux (`ai.ts`), serveur de matchs (`server/`, clés Redis `baston:*`), routes `app/api/baston/*`, interface `ui/` (hub + arène). Modes : bots, défi fantôme (équipe de défense d'un pote pilotée par l'IA, classé), duel en direct ou par correspondance (classé). Démo sans compte : `/baston/demo`.

```
npm run test:battle   # moteur + serveur
npm run sim:battle    # banc d'équilibrage (taux de victoire par type, rareté, IA)
```

## Mini-jeux « L'Arrière-salle » (`src/minigames/`)

Une salle de jeux qui réutilise les cartes du groupe, ouverte depuis l'onglet Quêtes (page `/jeux`) : Quitte ou double (plus ou moins sur les stats) et son défi du jour, Quiz des potes, Portrait-robot, paris sur des combats d'exhibition (Le Ring), draft et série de combats (L'Arène), tournois à élimination retransmis en direct, deux duels sur un seul téléphone (Le Pli, Flash) et un jeu de table pour les soirées (La Tournée, mode apéro en option). Gains en jetons plafonnés par jour, progression branchée sur l'économie (XP, quêtes, succès). Routes `app/api/minigames/*`, clés Redis `mg:*`.

```
npm run test:minigames   # moteur et serveur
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

## Vie privée

Accord obligatoire à la capture, groupes privés, photos privées, suppression par la personne photographiée (si elle est membre), le créateur, le propriétaire ou l'admin ; signalement qui masque la photo immédiatement ; suppression de compte qui efface toutes les cartes où l'on apparaît.
