# Engagement : la chasse

Module isolé (`src/engagement`) qui donne envie de capturer **plus de monde** et **les moments les plus drôles**, avec un ton humour noir assumé (textes dans [`copy.ts`](copy.ts)). Réglages dans [`config.ts`](config.ts). `npm run test:engagement` lance les tests (moteur + parcours complet sur un faux Upstash en mémoire).

## Les boucles

| Mécanique | Règle | Pourquoi c'est addictif |
|---|---|---|
| **Potédex du groupe** | Grille de tous les membres : en couleur ceux que tu as capturés, en silhouette les autres. Paliers 25/50/75/100 % (25, 60, 120, 300 jetons). Premier·e du groupe à capturer un membre : +15 jetons (« découverte »). Les invité·es hors groupe sont affichés à part et **ne comptent pas**. | Collection à compléter, silhouettes visibles, « il ne te manque plus que X ». |
| **Classement du Potédex** | Qui possède le plus de monde. Quand quelqu'un te dépasse, tu reçois une alerte. | Jalousie sociale. |
| **Avis de recherche du jour** | Chaque jour (coupure à 6h), 2 membres qui n'ont pas été capturés depuis longtemps sont mis à prix (30 + 8 jetons par jour sans capture, max 200). 1er chasseur : 100 %, 2e : 50 %. La cible qui tient toute la journée touche une **prime de cavale** (20 jetons). | Course quotidienne, raison de revenir chaque jour. Faire circuler les cartes vers les gens oubliés. |
| **Contrats entre joueurs** | Tu bloques 20 à 300 jetons sur la tête d'un membre, avec un motif choisi dans une liste (pas de texte libre). Le premier à le capturer (hors toi et la cible) encaisse. 48 h sans capture : tu es remboursé·e et la cible touche 25 % en prime de cavale (payée par le jeu). 2 contrats actifs max. | Rivalités, histoires de soirée, enjeux. |
| **Réactions de drôlerie** | 😂 (1 pt) 💀 (2) 🔥 (1) 👑 (1) sur les cartes des autres, une par personne. Paliers 3/8/15 points : jetons pour la personne qui a pris la photo (10/30/80) et un peu pour la star si elle est membre (5/15/40). Paliers jamais repayés. **Photo de la semaine** : +100 jetons, annoncée à tout le groupe. | Pousse à chercher la photo la plus drôle, pas seulement la plus rare. |
| **Série de chasse** | Jours de jeu consécutifs avec au moins une capture. Paliers 3/7/14/30 jours. Notification « série en danger » le soir. Distincte de la série de connexion du module économie. | Aversion à la perte. |
| **Rafale** | Personnes **différentes** capturées à moins de 15 min d'intervalle : +5 jetons par cran, max 30. | Moments de frénésie en soirée. |
| **Récap de soirée** | Pour chaque nuit (21h-5h) : captures, victimes, et trophées (Tueur·se en série, Personne la plus traquée, Photo la plus drôle, Premier sang, Dernier·e survivant·e, Pacte avec le diable, Chasseur·se de primes, Rafale). Image 1080×1350 partageable, **sans aucune photo**. Notification « récap prêt » le lendemain midi. | Souvenirs, partage hors de l'app, envie de figurer au palmarès. |
| **Alertes et push** | Boîte de réception dans l'app + Web Push (6 max par jour et par personne, réglables type par type). | Ramène les gens dans l'app au bon moment. |

## Consentement et anti-humiliation

- La capture garde la case « la personne est d'accord » de la base. Rappel affiché dans l'écran des primes : un refus, c'est la cavale qui continue.
- Seuls les **membres du groupe** peuvent être recherchés ou sous contrat, et seulement si la carte désigne le membre (« C'est un joueur du groupe ? »). Les inconnu·es ne rapportent rien de plus.
- Chaque membre peut refuser les avis de recherche (`prefs.wantedOptOut`). Le « ne pas me capturer » du module social (`social:privacy:{uid}.blockCapture`) est aussi respecté. Refuser annule et rembourse les contrats en cours.
- Inconnu·es (`subjectKind: "inconnu"`, PR #7 de la base) : **dex de la rue** par archétype × rareté (8 types × 6 raretés), série, rafale, votes et bonus « culot » (20 jetons) si la personne a dit oui (`strangerConsent`, posé par la case « Je lui ai demandé, et c'est oui » du formulaire de capture). Une carte d'inconnu·e ne rapporte **rien** si sa photo est gardée sans accord, et sa fiche n'affiche alors pas les réactions (`votes().locked`). Jamais de prime, de contrat ni de trophée nominatif sur un·e inconnu·e.
- Pas de texte libre sur les contrats, uniquement des motifs prédéfinis.
- La personne photographiée (ou l'auteur·rice) peut retirer une carte de tous les classements de drôlerie et du récap. On ne vote pas pour sa propre photo. Les photos signalées ne peuvent pas recevoir de votes.
- Aucun trophée négatif (« pire photo » etc.). Les blagues visent la mort, la nuit, l'obsession du jeu et la chasse, jamais le physique, l'origine, la religion, le handicap, la sexualité ou le genre.

## Intégration

- `app/api/[...path]/route.ts` : `engagement().onCapture(...)` après l'enregistrement d'une capture (réponse : `engagement.notifications`), et `engagement().onCardDeleted(...)` dans `deleteCard`. Les deux sont protégés : ils ne cassent jamais l'action de base.
- `components/App.tsx` : bouton 🔥 dans l'en-tête (série + alertes non lues) qui ouvre l'écran Chasse, réactions sous chaque carte, messages de chasse après une capture.
- `notify(gid, uid, kind, text)` est exporté pour les autres modules (le fil social veut s'en servir).
- Économie : pont prêt dans [`bridges.ts`](bridges.ts) vers `economy().onExternal` (`bounty.won`, `vote.received`, `potedex.completed`), à brancher en une ligne quand les deux modules sont sur main.

## Routes (`app/api/engagement/[...path]`)

| Route | Corps / paramètres |
|---|---|
| `GET engagement/state?g=` | tout l'écran Chasse |
| `GET engagement/badge?g=` | pastille de l'en-tête |
| `GET engagement/recap?g=&day=` | récap d'une nuit (par défaut la dernière commencée) |
| `GET engagement/recap-image?g=&day=` | image PNG du récap |
| `GET engagement/votes?g=&card=` | réactions d'une carte |
| `POST engagement/vote` | `{groupId, cardId, emoji \| null}` |
| `POST engagement/veto` | `{groupId, cardId, on}` |
| `POST engagement/bounties` | `{groupId, targetId, amount, motive}` |
| `POST engagement/bounties/cancel` | `{groupId, id}` |
| `POST engagement/prefs` | `{groupId, wantedOptOut?, muted?}` |
| `POST engagement/inbox/read` | `{groupId}` |
| `POST engagement/push/subscribe` · `push/unsubscribe` | `{groupId, subscription}` · `{groupId, endpoint}` |
| `GET /api/cron/engagement?job=evening\|noon` | Vercel Cron (voir `vercel.json`), protégé par `CRON_SECRET` |

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | notifications push (`npx web-push generate-vapid-keys`). Sans elles, seule la boîte de réception marche. |
| `CRON_SECRET` | protège la route cron (Vercel l'envoie tout seul). |

## Clés Redis (préfixe `eng:`)

| Clé | Contenu |
|---|---|
| `eng:{gid}:dex` | hash personne → `{name, firstBy, firstAt, count, lastAt}` (Potédex du groupe) |
| `eng:{gid}:pdex:{uid}` | hash personne → `{firstAt, count}` (Potédex d'un joueur) |
| `eng:{gid}:player:{uid}` | série, rafale, paliers payés, préférences |
| `eng:{gid}:wanted:{jour}` | avis de recherche du jour et chasseurs |
| `eng:{gid}:bounties` | hash des contrats |
| `eng:{gid}:votes:{cid}` · `eng:{gid}:funny` · `eng:{gid}:funnytier` · `eng:{gid}:veto` | réactions, classement de drôlerie, paliers payés, cartes retirées |
| `eng:{gid}:inbox:{uid}` · `eng:{gid}:unread:{uid}` | alertes |
| `eng:{gid}:log` | événements de la nuit pour le récap (primes, rafales, séries) |
| `eng:{gid}:flags` | attributions uniques (photo de la semaine, notification de récap) |
| `eng:push:{uid}` · `eng:pushcount:{uid}:{jour}` | abonnements push, plafond quotidien |
| `eng:groups` | groupes actifs (pour le cron) |
