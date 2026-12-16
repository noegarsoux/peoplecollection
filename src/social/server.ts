/** Contexte de production : Redis partagé de la base + Vercel Blob. Serveur uniquement. */
import { del as blobDel } from "@vercel/blob";
import { redis } from "@/lib/db";
import type { SocialCtx } from "./ctx";
import { UpstashKV } from "./store/upstash";

let kv: UpstashKV | null = null;

export function socialCtx(): SocialCtx {
  kv ??= new UpstashKV(redis());
  return { kv, now: Date.now, deletePhoto: (path) => blobDel(path) };
}
