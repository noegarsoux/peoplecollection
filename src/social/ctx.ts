import type { KV } from "./store/kv";

/** Dépendances injectées : permettent de tester toute la logique sans Redis ni Blob. */
export type SocialCtx = {
  kv: KV;
  now: () => number;
  /** Supprime une photo du stockage privé (Vercel Blob en prod). */
  deletePhoto: (path: string) => Promise<void>;
};
