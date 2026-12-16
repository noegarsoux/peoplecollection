/**
 * Ponts vers les autres modules, sans dépendance dure (chaque module vit dans sa PR).
 *
 * Économie (src/economy, PR « Économie et progression ») : une fois les deux modules sur main,
 * brancher une seule fois, par exemple en haut de app/api/engagement/[...path]/route.ts et de
 * app/api/[...path]/route.ts :
 *
 *   import { economy } from "@/src/economy";
 *   import { setEconomyHook } from "@/src/engagement/bridges";
 *   setEconomyHook((gid, uid, ev) => economy().onExternal(gid, uid, ev));
 *
 * Les événements sont idempotents côté économie (id stable).
 */
export type ExternalEvent = { kind: "bounty.won" | "vote.received" | "potedex.completed"; id: string };
type Hook = (gid: string, uid: string, ev: ExternalEvent) => Promise<unknown>;

let economyHook: Hook | null = null;
export function setEconomyHook(fn: Hook) {
  economyHook = fn;
}
export async function emitEconomy(gid: string, uid: string, ev: ExternalEvent) {
  if (!economyHook) return;
  try {
    await economyHook(gid, uid, ev);
  } catch (e) {
    console.error("engagement → économie", e);
  }
}
