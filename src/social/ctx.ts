import type { KV } from "./store/kv";
import type { BaseTrade, Card } from "./types";

/**
 * Crochets facultatifs branchés une fois par l'app (lib/wiring.ts). Ils préviennent les autres
 * modules sans que le social ne les importe. Absents dans les tests : rien ne se passe.
 */
export type SocialHooks = {
  /** Une carte vient d'être supprimée avec toutes ses traces sociales : aux autres modules de nettoyer les leurs. */
  cardPurged?: (gid: string, card: Card) => Promise<unknown>;
  /** Une offre ou une contre-offre vient d'être envoyée à `trade.to`. */
  tradeProposed?: (gid: string, trade: BaseTrade, fromName: string) => Promise<unknown>;
};

/** Dépendances injectées : permettent de tester toute la logique sans Redis ni Blob. */
export type SocialCtx = {
  kv: KV;
  now: () => number;
  /** Supprime une photo du stockage privé (Vercel Blob en prod). */
  deletePhoto: (path: string) => Promise<void>;
  hooks?: SocialHooks;
};

/** Appelle un crochet sans jamais faire échouer l'action en cours. */
export async function runHook(fn: () => Promise<unknown> | undefined) {
  try {
    await fn();
  } catch (e) {
    console.error("social → autres modules", e);
  }
}
