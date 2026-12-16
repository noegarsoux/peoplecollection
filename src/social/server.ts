/** Contexte de production : Redis partagé de la base + stockage des photos (lib/photos). Serveur uniquement. */
import { redis } from "@/lib/db";
import { deletePhoto } from "@/lib/photos";
import type { SocialCtx } from "./ctx";
import { UpstashKV } from "./store/upstash";

let kv: UpstashKV | null = null;

export function socialCtx(): SocialCtx {
  kv ??= new UpstashKV(redis());
  return { kv, now: Date.now, deletePhoto };
}
