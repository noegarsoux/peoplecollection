# L'Arrière-salle : mini-jeux, paris et tournois

Une salle de jeux derrière le jeu principal. Tous les jeux se jouent avec les cartes du groupe,
rapportent des jetons (`Member.coins`, la monnaie de la base) et nourrissent la progression
(XP, quêtes, succès, pass de saison) par le pont vers l'économie. Aucun argent réel, nulle part.

Page : `/jeux?g=<groupe>` (tuile « L'Arrière-salle » de l'onglet Quêtes). L'écran courant est
dans le hash : `#/ring/x12`, `#/tournoi/t34`, `#/arene`, `#/hl/defi`…

## Les jeux

| Jeu | Écran | Règle en une phrase | Gains |
|---|---|---|---|
| Quitte ou double | `#/hl` | « Plus ou moins » sur les stats de deux cartes. Chaque bon choix gonfle la cagnotte, une erreur ne laisse que la part à l'abri (tous les 5 bons choix). On encaisse quand on veut. | plafond des jeux solo |
| Défi du jour | `#/hl/defi` | La même série pour tout le groupe, une tentative par joueur. | 10 jetons, puis 40 au vainqueur le lendemain |
| Quiz des potes | `#/quiz` | Huit questions sur les cartes du groupe : à qui est ce roast, ce titre, qui a pris cette photo, laquelle est la plus forte. Plus on répond vite, plus ça paie. | plafond des jeux solo |
| Portrait-robot | `#/quiz/robot` | Cinq suspects à identifier avec le moins d'indices possible. La photo est le dernier indice. | plafond des jeux solo |
| Le Ring | `#/ring` | Combats d'exhibition entre cartes du groupe, avec des cotes. Un combat toutes les deux heures, et des combats express (90 secondes pour parier) lancés par les joueurs. | mise × cote |
| L'Arène | `#/arene` | Draft de cinq cartes parmi celles de tout le groupe, puis des combats à trois contre trois jusqu'à cinq victoires ou deux défaites. Les bonnes équipes reviennent en « fantômes » affronter les autres joueurs. | 5 à 130 jetons |
| Le Tournoi | `#/tournoi` | Quatre ou huit équipes, élimination directe, retransmission en direct pour tout le groupe, paris sur chaque match. Trois modes : loterie, draft, mes cartes. Les places vides sont tenues par la maison. | la cagnotte |
| Le Pli | `#/pli` | Deux joueurs, un seul téléphone posé entre eux. Cinq cartes chacun, cinq manches, la stat qui compte tombe au dernier moment. | 5 jetons chacun |
| Flash | `#/flash` | Deux joueurs, un seul téléphone. Une consigne, des cartes qui défilent : le premier qui tape quand il faut marque, celui qui tape trop tôt offre le point. | 5 jetons chacun |
| La Tournée | `#/tournee` | Jeu de table pour toute la soirée : on pioche une carte du groupe, son type fait la loi. | aucun |

Fil rouge : la **carte de fidélité**. Une partie terminée remplit une case (quatre par jour au
plus), la dixième case paie 100 jetons.

### Garde-fous sur les jetons

Tous les chiffres sont dans `config.ts`.

- Jeux solo (Quitte ou double, quiz) : 60 jetons par joueur et par journée de jeu.
- Paris : mise de 5 à 100 jetons, un seul ticket par combat, 400 jetons misés par jour au plus.
  Les cotes viennent de 240 combats simulés, avec 6 % de marge pour la maison.
- Arène : une entrée offerte par jour, puis 40 jetons, trois entrées par jour au plus.
- Tournoi : inscription à 0, 20 ou 50 jetons. La maison ajoute 10 jetons par joueur inscrit,
  pour trois tournois par jour au plus.
- Duels sur un téléphone : prime versée trois fois par jour.

La journée de jeu finit à 6 h (Paris), comme pour l'économie et la chasse.

### Mode apéro

Éteint par défaut. Il s'allume dans la salle, par appareil, après une confirmation (« tout le
monde ici est majeur »). Il ajoute seulement une ligne de conséquence à la fin des jeux
(des gorgées à distribuer ou à boire) et ouvre la version complète de La Tournée. Rien n'est
jamais imposé, rien n'est compté par le serveur, aucune récompense ne dépend de l'alcool, et
La Tournée envoie à l'eau la personne qui cumule (`apero.waterAt`). Sans le mode apéro,
La Tournée se joue avec des points de gage.

## Ce que le serveur garantit

- Les réponses ne quittent jamais le serveur avant le choix du joueur (valeur cachée du
  « plus ou moins », bonne réponse d'un quiz, photo d'un suspect, résultat d'un combat).
- Un combat du Ring est résolu à la première visite après l'heure prévue, sous verrou, avec une
  graine tirée à ce moment-là : personne ne peut connaître le résultat avant la fermeture des
  paris (3 secondes avant le combat). La graine est publiée avec le résultat : le combat se
  rejoue à l'identique dans le navigateur.
- Un tournoi est joué en entier au coup d'envoi, puis dévoilé match par match selon l'heure.
  Les paris d'un match ferment 5 secondes avant qu'il soit dévoilé.
- Chaque versement est fait une seule fois (`once`), les jetons bougent par un script Lua
  (pas de lecture puis réécriture du membre), les plafonds du jour sont des compteurs atomiques.
- Rien ne tourne en tâche de fond : tout est créé ou résolu à la visite d'un joueur.

## Vie privée

- Les jeux ne piochent que dans les cartes visibles du groupe : pas de carte signalée ni en
  attente d'accord (`hiddenCardIds`).
- Un joueur peut retirer des mini-jeux toutes les cartes qui le représentent
  (`POST prefs {optOut: true}`, bouton dans la salle).
- Une carte supprimée disparaît partout, y compris d'un combat déjà affiché, d'un tournoi en
  cours ou du journal de la salle : son nom devient « Carte retirée ».
- Les photos passent par la route privée de la base (`/api/photo/:id`). Celle du Portrait-robot
  passe par `GET photo`, qui ne dit pas de quelle carte il s'agit.
- Les textes des jeux respectent les limites du ton du projet : on se moque des situations,
  jamais du physique, de l'origine, de la religion, du handicap, de l'orientation ou du genre.

## Routes

Toutes sous `/api/minigames/` (`app/api/minigames/[...path]/route.ts`). Le groupe est dans
`groupId` (corps) ou `?g=` (adresse). Chaque réponse porte `now`, l'heure du serveur.

| Route | Corps ou réponse |
|---|---|
| `GET state` | tout l'état de la salle pour le joueur (`HubState`) |
| `GET live` | combats du Ring et tournois en cours, pour les écrans qui se rafraîchissent |
| `GET badge` | `{free, live}` : parties offertes du jour, direct en cours |
| `GET pool` · `GET boards` | cartes admises dans les jeux · classements |
| `POST prefs` | `{optOut}` |
| `POST hl/start` · `hl/guess` · `hl/cash` | `{daily}` · `{runId, guess: "plus" \| "moins" \| "temps"}` · `{runId}` |
| `POST quiz/start` · `quiz/clue` · `quiz/answer` | `{mode: "potes" \| "robot"}` · `{runId}` · `{runId, choice}` |
| `GET photo?run=&q=` | photo d'un suspect, une fois l'indice révélé |
| `GET fights/{id}` · `POST fights/express` · `POST fights/bet` | · · `{fightId, side: 0 \| 1, stake}` |
| `POST arena/start` · `arena/pick` · `arena/fight` · `arena/abandon` | · `{cardId}` · `{lineup: [3 ids]}` · |
| `GET tournaments/{id}` · `POST tournaments` | · `{name, size: 4 \| 8, fee: 0 \| 20 \| 50, mode: "loterie" \| "draft" \| "equipe"}` |
| `POST tournaments/join` · `leave` · `start` · `cancel` · `pick` | `{id}` (et `{cardId}` pour `pick`) |
| `POST duel/finish` | `{game: "pli" \| "flash", players: [{uid} \| {name}], score: [a, b]}` |

## Clés Redis

Tout est sous `mg:{gid}:`. Le module ne réécrit aucune clé de la base, à part les jetons d'un
membre (script Lua) et une ligne dans le fil du groupe pour les gros coups.

| Clé | Contenu | Durée |
|---|---|---|
| `run:{id}` · `hl:current:{uid}` | partie solo en cours | 2 h |
| `hl:daily:{jour}` · `hl:steps:{jour}` | classement et série du défi du jour | 4 jours |
| `board:{jeu}` | classements (zsets) : `hl`, `potes`, `robot`, `arena`, `tournois`, `paris:{semaine}` | permanents, sauf paris (3 semaines) |
| `day:{jour}:{compteur}:{uid}` | plafonds du jour : `arcade`, `stakes`, `arena`, `duels`, `stamps`, `eco:{sorte}` | 2 jours |
| `once:{quoi}` · `lock:{quoi}` | versements déjà faits · verrous | 7 jours · 10 s |
| `loyalty` · `loyalty:done` | cases de la carte de fidélité · cartes terminées (hashes par joueur) | permanents |
| `fight:{id}` · `bets:{id}` · `fights` · `express` | combats du Ring, tickets, liste, combat express en cours | 48 h |
| `arena:{uid}` · `ghosts` | passage à l'Arène en cours · équipes fantômes (24 au plus) | 36 h · permanent |
| `tournament:{id}` · `tournaments` | tournois | 48 h |
| `journal` | les 40 dernières lignes de la salle | permanent |
| `optout` · `duels` · `open` | joueurs retirés des jeux · face-à-face · salle ouverte ou non | permanents (`open` : 24 h) |

Ménage : `purgeGroup(gid)` et `purgeMember(gid, uid)`, appelés par `lib/cleanup.ts`.

## Branchement avec les autres modules

Le module n'importe aucun autre module. Il expose deux ponts (`bridges.ts`), reliés une seule
fois dans `lib/wiring.ts` :

- `setMinigamesEconomyHook` : `minigame.played`, `quiz.perfect`, `bet.won`, `arena.perfect`,
  `tournament.won` partent vers `economy().onExternal`. Avant l'envoi, chaque sorte est
  plafonnée par joueur et par journée de jeu (`economyCaps`, et quatre parties par jour pour
  `minigame.played`). Côté économie : XP et points de saison (`src/economy/config.ts`), quêtes
  `d_minigames`, `d_bet`, `w_minigames`, succès « Pilier de l'Arrière-salle », « Nez creux »,
  « Profileur », « Champion de salon » et un succès secret.
- `setMinigamesNotifyHook` : un combat express ou un tournoi qui s'ouvre prévient le reste du
  groupe (une alerte par demi-heure pour les combats express, une par dix minutes pour les
  tournois), et le vainqueur d'un tournoi est prévenu. L'alerte ouvre directement le bon écran.
  Sorte d'alerte côté chasse : `jeux`, qu'on peut couper dans les réglages.

Dans l'app : la tuile de l'onglet Quêtes (`components/Quests.tsx`) et sa pastille viennent de
`minigames().badge()`, lu par le résumé commun (`lib/home.ts`).

Le moteur de combat n'est appelé qu'à un seul endroit, `engine/fight.ts` (aujourd'hui
`simulateBattle` de `lib/game.ts`). Les cotes, les paris, l'Arène, les tournois et les
rediffusions passent tous par là.

## Organisation

```
config.ts        tous les réglages
copy.ts          tous les textes
engine/          règles pures, sans entrée ni sortie (tirages, cotes, tableau de tournoi, duels)
service/         le serveur : une fonction par action, sur l'interface Store
store.ts         interface Store et sa version en mémoire (tests)
redis-store.ts   version Upstash, ménage
bridges.ts       ponts vers l'économie et les alertes
ui/              la salle : GamesApp (coquille), un fichier par écran, deux feuilles de style
```

Les fichiers du moteur et du serveur s'importent avec l'extension `.ts` et n'utilisent que de
la syntaxe effaçable : les tests tournent avec Node seul.

```
npm run test:minigames   # moteur et serveur, 83 tests, sans Redis
```

Les écrans utilisent les cartes de `src/cards` (`PersonCard`) et leurs polices. Les couleurs
et les polices lisent les variables du design system quand elles existent (`--pc-*`), avec des
valeurs de secours.
