# Module social

Classements, fil enrichi, marché d'échanges, mode soirée, consentement et vie privée.
S'appuie sur les données de la base (groupes, membres, cartes, échanges, fil) sans les dupliquer.

## Écrans
- `/social?g={gid}` : Fil (réactions, commentaires), Classements, Marché (annonces, offres, contre-offres), Soirées, Vie privée.
- `/soiree?code=XXXXX` : rejoindre une soirée (et le groupe si besoin).
- `/soiree/{id}` : soirée en direct sur téléphone (défis, édition limitée, classement, régie de l'hôte).
- `/soiree/{id}/ecran` : écran géant à projeter sur la télé.
- `/revendiquer/{token}` : la personne photographiée supprime, masque ou revendique sa carte, même sans compte.

## API (`app/api/social/[...path]/route.ts`)
Fil `GET feed`, `POST feed/:id/react|comment|uncomment` · Classements `GET leaderboards` · Marché `GET|POST market`, `POST market/:id/offer|close`, `POST trades/:id/counter`, `GET cards/:id/history`, `GET editions` · Soirées `GET|POST parties`, `POST parties/join`, `GET parties/:id`, `POST parties/:id/leave|end|extend|flash|submit|judge` · Vie privée `GET|POST privacy`, `POST consent/:cardId`, `POST claims`, `GET claims/:token`, `GET claims/:token/photo`, `POST claims/:token/delete|hide|claim`.

## Mode soirée
- Progression des défis recalculée à partir des vraies données (cartes, échanges, combats) sur la fenêtre de la soirée : rien à synchroniser, impossible de tricher via l'API.
- Les N premières cartes capturées par les invité·es sont numérotées n/N (édition limitée, hash `group:{gid}:social:editions`), la 1re et la dernière en or.
- Défis flash lancés par l'hôte, preuves validées à la main. Fin automatique à l'heure prévue : trophées, points ajoutés au classement « Bêtes de soirée », annonce dans le fil.

## Crochets à brancher dans la base
```ts
import { socialCtx, assertCaptureAllowed, afterCapture, visibleCards } from "@/src/social";
await assertCaptureAllowed(socialCtx(), subjectUserId, user.id); // POST capture, avant l'IA
await afterCapture(socialCtx(), card);                              // POST capture, après l'enregistrement
cards = await visibleCards(socialCtx(), gid, user.id, cards);       // GET state
```
Sans ces crochets, les préférences « refuser les captures » et « valider chaque carte » ne sont pas appliquées.

## Tests
`npm run test:social` (Redis en mémoire, horloge simulée).
