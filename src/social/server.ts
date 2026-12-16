/** Contexte de production : Redis partagé de la base + stockage des photos (lib/photos). Serveur uniquement. */
import { redis } from "@/lib/db";
import { deletePhoto } from "@/lib/photos";
import type { SocialCtx, SocialHooks } from "./ctx";
import { UpstashKV } from "./store/upstash";

let kv: UpstashKV | null = null;
let hooks: SocialHooks = {};

/** Branche les crochets vers les autres modules (appelé une fois par lib/wiring.ts). */
export function setSocialHooks(h: SocialHooks) {
  hooks = h;
}

export function socialCtx(): SocialCtx {
  kv ??= new UpstashKV(redis());
  return { kv, now: Date.now, deletePhoto, hooks };
}
