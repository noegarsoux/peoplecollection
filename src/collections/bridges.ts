/**
 * Ponts vers les autres modules, sans dépendance dure (chaque module vit dans sa PR).
 *
 * Économie (src/economy) : une fois sur main, brancher une fois (ex. en haut de app/api/[...path]/route.ts) :
 *   import { economy } from "@/src/economy";
 *   import { setCollectionsEconomyHook } from "@/src/collections/bridges";
 *   setCollectionsEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
 * Il faut que l'économie accepte les kinds « collection.tier » et « goal.completed » (idempotents par id).
 *
 * Push (src/engagement) : setCollectionsNotifyHook((gid, uid, kind, text) => notify(gid, uid, kind, text)).
 */
export type CollectionsExternalEvent = { kind: "collection.tier" | "goal.completed"; id: string };
type EconomyHook = (gid: string, uid: string, ev: CollectionsExternalEvent) => Promise<unknown>;
type NotifyHook = (gid: string, uid: string, kind: string, text: string) => Promise<unknown>;

let economyHook: EconomyHook | null = null;
let notifyHook: NotifyHook | null = null;
export const setCollectionsEconomyHook = (fn: EconomyHook) => void (economyHook = fn);
export const setCollectionsNotifyHook = (fn: NotifyHook) => void (notifyHook = fn);

export async function emitEconomy(gid: string, uid: string, ev: CollectionsExternalEvent) {
  if (!economyHook) return;
  try {
    await economyHook(gid, uid, ev);
  } catch (e) {
    console.error("collections → économie", e);
  }
}
export async function emitNotify(gid: string, uids: string[], kind: string, text: string) {
  if (!notifyHook) return;
  await Promise.all(
    uids.map((u) =>
      notifyHook!(gid, u, kind, text).catch((e) => console.error("collections → push", e)),
    ),
  );
}
