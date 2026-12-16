import type { Redis } from "@upstash/redis";
import type { KV } from "./kv";

/** KV adossé au client Upstash partagé de la base (`redis()` dans lib/db.ts). */
export class UpstashKV implements KV {
  constructor(private r: Redis) {}

  get<T>(key: string) {
    return this.r.get<T>(key);
  }
  async mget<T>(keys: string[]) {
    if (keys.length === 0) return [];
    return this.r.mget<(T | null)[]>(...keys);
  }
  async set(key: string, value: unknown, opts?: { nx?: boolean; px?: number }) {
    let res: unknown;
    if (opts?.nx && opts.px) res = await this.r.set(key, value, { nx: true, px: opts.px });
    else if (opts?.nx) res = await this.r.set(key, value, { nx: true });
    else if (opts?.px) res = await this.r.set(key, value, { px: opts.px });
    else res = await this.r.set(key, value);
    return res === "OK";
  }
  async del(...keys: string[]) {
    if (keys.length) await this.r.del(...keys);
  }
  incr(key: string) {
    return this.r.incr(key);
  }
  async expire(key: string, seconds: number) {
    await this.r.expire(key, seconds);
  }
  async sadd(key: string, ...m: string[]) {
    if (m.length) await this.r.sadd(key, m[0], ...m.slice(1));
  }
  async srem(key: string, ...m: string[]) {
    if (m.length) await this.r.srem(key, ...m);
  }
  async smembers(key: string) {
    return ((await this.r.smembers(key)) as unknown[]).map(String);
  }
  async sismember(key: string, member: string) {
    return (await this.r.sismember(key, member)) === 1;
  }
  scard(key: string) {
    return this.r.scard(key);
  }
  async zadd(key: string, score: number, member: string) {
    await this.r.zadd(key, { score, member });
  }
  zincrby(key: string, inc: number, member: string) {
    return this.r.zincrby(key, inc, member);
  }
  async zrem(key: string, ...m: string[]) {
    if (m.length) await this.r.zrem(key, ...m);
  }
  async zscore(key: string, member: string) {
    const s = await this.r.zscore(key, member);
    return s === null || s === undefined ? null : Number(s);
  }
  async zrevrange(key: string, start: number, stop: number) {
    const raw = (await this.r.zrange(key, start, stop, { rev: true, withScores: true })) as unknown[];
    const out: { member: string; score: number }[] = [];
    for (let i = 0; i < raw.length; i += 2) out.push({ member: String(raw[i]), score: Number(raw[i + 1]) });
    return out;
  }
  async zrangebyscore(key: string, min: number, max: number) {
    return ((await this.r.zrange(key, min, max, { byScore: true })) as unknown[]).map(String);
  }
  async zmembersRev(key: string) {
    return ((await this.r.zrange(key, 0, -1, { rev: true })) as unknown[]).map(String);
  }
  async hget<T>(key: string, field: string) {
    return ((await this.r.hget(key, field)) as T) ?? null;
  }
  async hset(key: string, field: string, value: unknown) {
    await this.r.hset(key, { [field]: value });
  }
  async hgetall<T>(key: string) {
    return ((await this.r.hgetall(key)) as Record<string, T> | null) ?? {};
  }
  async hdel(key: string, ...fields: string[]) {
    if (fields.length) await this.r.hdel(key, ...fields);
  }
  async lpush(key: string, ...values: unknown[]) {
    if (values.length) await this.r.lpush(key, ...values);
  }
  async lrange<T = string>(key: string, start: number, stop: number) {
    return (await this.r.lrange(key, start, stop)) as T[];
  }
  async ltrim(key: string, start: number, stop: number) {
    await this.r.ltrim(key, start, stop);
  }
}
