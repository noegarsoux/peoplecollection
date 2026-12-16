import type { KV } from "./kv";

type Entry =
  | { t: "v"; v: unknown }
  | { t: "s"; v: Set<string> }
  | { t: "z"; v: Map<string, number> }
  | { t: "l"; v: unknown[] }
  | { t: "h"; v: Map<string, unknown> };

/** KV en mémoire : tests et développement local sans Redis. */
export class MemoryKV implements KV {
  private data = new Map<string, Entry>();
  private ttl = new Map<string, number>();
  constructor(private now: () => number = Date.now) {}

  private live(key: string): Entry | undefined {
    const exp = this.ttl.get(key);
    if (exp !== undefined && exp <= this.now()) {
      this.data.delete(key);
      this.ttl.delete(key);
    }
    return this.data.get(key);
  }
  private of<T extends Entry["t"]>(key: string, t: T, create: boolean): Extract<Entry, { t: T }> | undefined {
    const e = this.live(key);
    if (e) {
      if (e.t !== t) throw new Error(`WRONGTYPE ${key}`);
      return e as Extract<Entry, { t: T }>;
    }
    if (!create) return undefined;
    const init = { t, v: t === "s" ? new Set() : t === "z" ? new Map() : t === "l" ? [] : t === "h" ? new Map() : null } as Extract<Entry, { t: T }>;
    this.data.set(key, init);
    return init;
  }
  private clone<T>(v: T): T {
    return v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
  }

  async get<T>(key: string) {
    const e = this.of(key, "v", false);
    return e ? this.clone(e.v as T) : null;
  }
  async mget<T>(keys: string[]) {
    return Promise.all(keys.map((k) => this.get<T>(k)));
  }
  async set(key: string, value: unknown, opts?: { nx?: boolean; px?: number }) {
    if (opts?.nx && this.live(key)) return false;
    this.data.set(key, { t: "v", v: this.clone(value) });
    if (opts?.px) this.ttl.set(key, this.now() + opts.px);
    else this.ttl.delete(key);
    return true;
  }
  async del(...keys: string[]) {
    for (const k of keys) {
      this.data.delete(k);
      this.ttl.delete(k);
    }
  }
  async incr(key: string) {
    const e = this.of(key, "v", true)!;
    e.v = Number(e.v ?? 0) + 1;
    return e.v as number;
  }
  async expire(key: string, seconds: number) {
    if (this.live(key)) this.ttl.set(key, this.now() + seconds * 1000);
  }

  async sadd(key: string, ...m: string[]) {
    const s = this.of(key, "s", true)!;
    m.forEach((x) => s.v.add(x));
  }
  async srem(key: string, ...m: string[]) {
    const s = this.of(key, "s", false);
    m.forEach((x) => s?.v.delete(x));
  }
  async smembers(key: string) {
    return [...(this.of(key, "s", false)?.v ?? [])];
  }
  async sismember(key: string, member: string) {
    return this.of(key, "s", false)?.v.has(member) ?? false;
  }
  async scard(key: string) {
    return this.of(key, "s", false)?.v.size ?? 0;
  }

  async zadd(key: string, score: number, member: string) {
    this.of(key, "z", true)!.v.set(member, score);
  }
  async zincrby(key: string, inc: number, member: string) {
    const z = this.of(key, "z", true)!;
    const next = (z.v.get(member) ?? 0) + inc;
    z.v.set(member, next);
    return next;
  }
  async zrem(key: string, ...m: string[]) {
    const z = this.of(key, "z", false);
    m.forEach((x) => z?.v.delete(x));
  }
  async zscore(key: string, member: string) {
    return this.of(key, "z", false)?.v.get(member) ?? null;
  }
  async zrevrange(key: string, start: number, stop: number) {
    const z = this.of(key, "z", false);
    if (!z) return [];
    const sorted = [...z.v.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))
      .map(([member, score]) => ({ member, score }));
    return sorted.slice(start, stop < 0 ? sorted.length + stop + 1 : stop + 1);
  }

  async zrangebyscore(key: string, min: number, max: number) {
    const z = this.of(key, "z", false);
    if (!z) return [];
    return [...z.v.entries()].filter(([, s]) => s >= min && s <= max).sort((a, b) => a[1] - b[1]).map(([m]) => m);
  }
  async zmembersRev(key: string) {
    return (await this.zrevrange(key, 0, -1)).map((x) => x.member);
  }

  async hget<T>(key: string, field: string) {
    const h = this.of(key, "h", false);
    return h && h.v.has(field) ? this.clone(h.v.get(field) as T) : null;
  }
  async hset(key: string, field: string, value: unknown) {
    this.of(key, "h", true)!.v.set(field, this.clone(value));
  }
  async hgetall<T>(key: string) {
    const h = this.of(key, "h", false);
    return Object.fromEntries([...(h?.v ?? [])].map(([k, v]) => [k, this.clone(v)])) as Record<string, T>;
  }
  async hdel(key: string, ...fields: string[]) {
    const h = this.of(key, "h", false);
    fields.forEach((f) => h?.v.delete(f));
  }

  async lpush(key: string, ...values: unknown[]) {
    const l = this.of(key, "l", true)!;
    for (const v of values) l.v.unshift(this.clone(v));
  }
  async lrange<T = string>(key: string, start: number, stop: number) {
    const l = this.of(key, "l", false);
    if (!l) return [];
    return this.clone(l.v.slice(start, stop < 0 ? l.v.length + stop + 1 : stop + 1)) as T[];
  }
  async ltrim(key: string, start: number, stop: number) {
    const l = this.of(key, "l", false);
    if (l) l.v = l.v.slice(start, stop < 0 ? l.v.length + stop + 1 : stop + 1);
  }
}
