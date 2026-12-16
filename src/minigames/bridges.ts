/**
 * Ponts vers les autres modules, sans dépendance dure : le module fonctionne seul (tests, démo),
 * et l'app le relie aux autres dans lib/wiring.ts, comme pour les autres modules :
 *
 *   setMinigamesEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
 *   setMinigamesNotifyHook((gid, uid, kind, text, path) => notify(gid, uid, "jeux", text, { url: … }));
 *
 * Les jetons, eux, n'attendent pas ces ponts : ils sont versés directement dans `Member.coins`,
 * la monnaie de la base que le module économie utilise aussi.
 */

/**
 * Ce que le module raconte à l'économie (XP, quêtes, succès, pass de saison).
 * `id` est stable : le même événement envoyé deux fois ne doit compter qu'une fois.
 * Chaque sorte est plafonnée par joueur et par journée de jeu avant d'être envoyée
 * (voir `economyCaps` dans config.ts) : la salle ne doit pas devenir une ferme à XP.
 */
export type MinigameEvent = {
  kind: "minigame.played" | "quiz.perfect" | "bet.won" | "arena.perfect" | "tournament.won";
  id: string;
};

/** `minigames.live` : il se passe quelque chose maintenant. `minigames.win` : tu as gagné quelque chose. */
export type MinigameNotice = "minigames.live" | "minigames.win";

type EconomyHook = (gid: string, uid: string, ev: MinigameEvent) => Promise<unknown> | unknown;
/** `path` est un écran de la salle (« /ring/x1 », « /tournoi/t1 »), à ouvrir quand on touche l'alerte. */
type NotifyHook = (gid: string, uid: string, kind: MinigameNotice, text: string, path?: string) => Promise<unknown> | unknown;

let economyHook: EconomyHook | null = null;
let notifyHook: NotifyHook | null = null;

export function setMinigamesEconomyHook(fn: EconomyHook | null) {
  economyHook = fn;
}

export function setMinigamesNotifyHook(fn: NotifyHook | null) {
  notifyHook = fn;
}

/** Ne fait jamais échouer une partie : une erreur du module voisin est seulement consignée. */
export async function emitEconomy(gid: string, uid: string, ev: MinigameEvent) {
  if (!economyHook) return;
  try {
    await economyHook(gid, uid, ev);
  } catch (e) {
    console.error("mini-jeux → économie", e);
  }
}

/** Alerte (boîte de réception et push du module chasse). Une erreur n'arrête ni la partie ni les autres envois. */
export async function emitNotify(gid: string, uids: readonly string[], kind: MinigameNotice, text: string, path?: string) {
  if (!notifyHook) return;
  for (const uid of uids) {
    try {
      await notifyHook(gid, uid, kind, text, path);
    } catch (e) {
      console.error("mini-jeux → alertes", e);
    }
  }
}
