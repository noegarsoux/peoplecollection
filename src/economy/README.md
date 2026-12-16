# Économie & progression

Module isolé (`src/economy`) qui donne au jeu sa boucle long terme : niveaux joueur, éclats, quêtes, succès, saisons avec pass gratuit, fusion et évolution de cartes, quotas de capture et rareté réelle. **Aucun argent réel.**

Tous les chiffres sont dans [`config.ts`](config.ts). `npm run sim:economy` simule une saison complète pour 6 profils de joueurs, `npm run test:economy` lance les tests.

## Ce que ça ajoute au jeu

| Système | Règle |
|---|---|
| **Niveau joueur** (par groupe) | XP sur chaque capture, combat, échange, fusion, évolution, quête, succès. Courbe `100 × n^1,45`. Chaque niveau donne des jetons, tous les 5 niveaux des éclats et une pellicule bonus, certains niveaux un titre. |
| **Mode soirée** | De 21h à 5h (heure de Paris) : XP ×1,5 sur les captures et la garantie de rareté avance deux fois plus vite. La journée de jeu se termine à **6h**, pour qu'une soirée compte pour un seul jour. |
| **Monnaies** | Les **jetons** restent dans `Member.coins` (base). Les **éclats** (nouveaux) viennent de la libération de cartes, des quêtes hebdo, des succès et du pass ; ils servent à la fusion et à l'évolution. |
| **Quêtes** | 3 du jour + 3 de la semaine, tirées de façon déterministe par joueur. 1 changement gratuit par jour, puis 30 jetons. Récompense à récupérer à la main. |
| **Succès** | 16 succès à paliers (Bronze, Argent, Or, Platine) + 6 secrets (Narcisse, Paparazzi, Fermeture des lumières…). Les paliers Or et Platine s'annoncent dans le fil du groupe. |
| **Saisons** | 42 jours, à partir du 30 novembre 2026. Thème tournant (Nuits Blanches, Carnaval, Grand Tournoi, Tous Différents) qui double les points d'une action. Pass gratuit de 40 paliers (jetons, éclats, pellicules, cadres et dos de carte exclusifs, titres). Classement de saison du groupe. |
| **Série de connexion** | Branchée sur le bonus quotidien existant. Jour 7 et jour 30 spéciaux. |
| **Chasse aux inconnus** | Cœur du jeu : une capture d'inconnu (`card.subjectKind = "inconnu"`) rapporte +50 XP et des points de saison en plus, a ses quêtes (du jour, de la semaine) et son succès « Chasseur de rue ». Aucune limite « même personne » pour les inconnus. |
| **Quotas de capture** | 12 captures max par journée de jeu. Pour les potes : 6 h avant de recapturer la même personne, 4 copies max d'une personne par semaine. Vérifiés **avant** l'appel IA. |
| **Pellicule bonus** | Achetable 60 jetons (3 par jour), gagnée en récompense. Utilisée quand la pellicule normale est vide. |
| **Rareté réelle** | Par groupe et par saison : 5 Légendaires max et **un seul Mythique**. Au-delà, la carte est rétrogradée d'un cran. |
| **Garantie anti-malchance** | Épique garantie au plus tard à la 20e capture sans Épique, Légendaire à la 60e (si le groupe a encore des Légendaires dispo). |
| **Fusion** | 3 cartes de même rareté, soit du même pote, soit 3 inconnus du même type → la meilleure monte d'une rareté (stats remises à l'échelle du budget de la rareté), 15 % de chance de devenir holo. Jusqu'à Légendaire. |
| **Évolution** | Carte niveau 10 → Éveillée (stats ×1,12), niveau 20 → Ultime (×1,18). Coûte jetons + éclats. Champ `stage` ajouté à la carte. |
| **Libérer une carte** | Supprime la carte contre des éclats et des jetons (double si holo). |

## Intégration (déjà faite dans cette PR)

`app/api/[...path]/route.ts` appelle le module à 5 endroits, chaque appel est protégé pour ne jamais casser l'action de base :

- `POST capture` : `precheckCapture` (avant l'IA), `resolveRarity` (après le tirage), `onCapture` (après l'enregistrement). La réponse contient `progression.notifications`.
- `POST battle` : `onBattle`. `POST trades` (accept) : `onTrade` pour les deux joueurs. `POST daily` : `checkin`.

Routes propres au module (`app/api/economy/[...path]/route.ts`) :

| Route | Corps |
|---|---|
| `GET economy/state?g=` | état complet pour l'écran Progression |
| `GET economy/leaderboard?g=` | classement de la saison |
| `POST economy/checkin` | `{groupId}` |
| `POST economy/quests/claim` · `quests/reroll` | `{groupId, questId}` |
| `POST economy/season/claim` | `{groupId, tier}` |
| `POST economy/films/buy` | `{groupId}` |
| `POST economy/cards/fuse` | `{groupId, cardIds: [3 ids]}` |
| `POST economy/cards/evolve` · `cards/recycle` | `{groupId, cardId}` |
| `POST economy/title` | `{groupId, title}` |

Autres modules : `economy().onExternal(gid, uid, { kind, id })`, idempotent par `id`, nourrit XP, pass, quêtes et succès. Sortes acceptées :

- chasse : `bounty.won`, `vote.received`, `potedex.completed` ;
- collections : `collection.tier`, `goal.completed` ;
- mini-jeux : `minigame.played`, `quiz.perfect`, `bet.won`, `arena.perfect`, `tournament.won` (plafonnés par joueur et par journée de jeu côté `src/minigames`, voir `economyCaps` dans sa config).

Ajouter une sorte : `ExternalKind` (`types.ts`), le tableau `EXTERNAL` (`engine.ts`), les XP et points de saison (`config.ts`).

Écran : `src/economy/ui/ProgressionSheet.tsx`, ouvert par le bouton « ★ Progression » de l'en-tête.

## Clés Redis

| Clé | Contenu |
|---|---|
| `eco:{gid}:player:{uid}` | profil de progression (JSON, écrit avec contrôle de version en Lua) |
| `eco:{gid}:s{saison}:rarity:{rareté}` | compteur de Légendaires / Mythiques de la saison |
| `eco:{gid}:s{saison}:board` | zset du classement de saison |

## Architecture

- `engine.ts` : moteur **pur** (aucune I/O). `processEvent(profil, événement)` gère XP, niveaux, quêtes, succès, pass, série. Idempotent par identifiant d'événement.
- `service.ts` : lecture-modification-écriture avec reprise (CAS), versement des jetons dans `Member.coins`, annonces dans le fil.
- `store.ts` / `redis-store.ts` : stockage en mémoire (tests, simulation) et Upstash.
- `cards.ts` : calculs de fusion, d'évolution et de libération sur le contrat `Card`.
