/**
 * Ponts vers les autres modules, sans dépendance dure : chaque module vit dans sa PR, celui-ci
 * fonctionne seul. Une fois les modules réunis sur main, brancher une seule fois, par exemple
 * en haut de app/api/minigames/[...path]/route.ts :
 *
 *   import { economy } from "@/src/economy";
 *   import { notify } from "@/src/engagement";
 *   import { setEconomyHook, setNotifyHook } from "@/src/minigames/bridges";
 *   setEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
 *   setNotifyHook((gid, uid, kind, text) => notify(gid, uid, kind, text));
 *
 * Les jetons, eux, n'attendent pas ces ponts : ils sont versés directement dans `Member.coins`,
 * la monnaie de la base que le module économie utilise aussi.
 */

/**
 * Ce que le module raconte à l'économie (XP, quêtes, succès, pass de saison).
 * `id` est stable : le même événement envoyé deux fois ne doit compter qu'une fois.
 */
export type MinigameEvent = {
  kind: "minigame.played" | "quiz.perfect" | "bet.won" | "arena.perfect" | "tournament.won";
  id: string;
};

type EconomyHook = (gid: string, uid: string, ev: MinigameEvent) => Promise<unknown> | unknown;
type NotifyHook = (gid: string, uid: string, kind: string, text: string) => Promise<unknown> | unknown;

let economyHook: EconomyHook | null = null;
let notifyHook: NotifyHook | null = null;

export function setEconomyHook(fn: EconomyHook | null) {
  economyHook = fn;
}

export function setNotifyHook(fn: NotifyHook | null) {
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

/** Notification (boîte de réception et push du module engagement). */
export async function emitNotify(gid: string, uids: readonly string[], kind: "minigames.live" | "minigames.win", text: string) {
  if (!notifyHook) return;
  for (const uid of uids) {
    try {
      await notifyHook(gid, uid, kind, text);
    } catch (e) {
      console.error("mini-jeux → notifications", e);
    }
  }
}
