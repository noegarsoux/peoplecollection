import { Redis } from "@upstash/redis";

// Upstash Redis : Vercel injecte KV_REST_API_* (intégration Marketplace) ou UPSTASH_REDIS_REST_*.
let client: Redis | null = null;
export function redis(): Redis {
  if (client) return client;
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("DB_NOT_CONFIGURED");
  client = new Redis({ url, token });
  return client;
}

export const K = {
  user: (id: string) => `user:${id}`,
  username: (name: string) => `username:${name.toLowerCase()}`,
  userGroups: (id: string) => `user:${id}:groups`,
  group: (gid: string) => `group:${gid}`,
  groupCode: (code: string) => `groupcode:${code.toUpperCase()}`,
  members: (gid: string) => `group:${gid}:members`,
  cards: (gid: string) => `group:${gid}:cards`,
  card: (cid: string) => `card:${cid}`,
  feed: (gid: string) => `group:${gid}:feed`,
  trades: (gid: string) => `group:${gid}:trades`,
  battles: (gid: string) => `group:${gid}:battles`,
  serial: (gid: string) => `group:${gid}:serial`,
  daily: (gid: string, day: string) => `group:${gid}:captures:${day}`,
};

export const newId = (prefix = "") =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
