/**
 * Faux Redis en mémoire pour les tests, qui imite la (dé)sérialisation d'@upstash/redis :
 * les valeurs non-chaînes sont stockées en JSON et relues avec JSON.parse quand c'est possible.
 * Horloge injectable pour les expirations (px / ex).
 */
import type { RedisLike } from './store';

const ser = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
const de = <T>(v: string | undefined | null): T | null => {
  if (v == null) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return v as unknown as T;
  }
};

export class MemoryRedis implements RedisLike {
  strings = new Map<string, string>();
  hashes = new Map<string, Map<string, string>>();
  lists = new Map<string, string[]>();
  zsets = new Map<string, Map<string, number>>();
  expiry = new Map<string, number>();
  /** Horloge des expirations (ms). */
  clock: () => number;

  constructor(clock: () => number = () => Date.now()) {
    this.clock = clock;
  }

  private alive(key: string) {
    const at = this.expiry.get(key);
    if (at != null && this.clock() >= at) {
      this.strings.delete(key);
      this.expiry.delete(key);
    }
  }

  async get<T = unknown>(key: string): Promise<T | null> {
    this.alive(key);
    return de<T>(this.strings.get(key));
  }

  async set(key: string, value: unknown, opts?: { nx?: boolean; px?: number; ex?: number }): Promise<'OK' | null> {
    this.alive(key);
    if (opts?.nx && this.strings.has(key)) return null;
    this.strings.set(key, ser(value));
    if (opts?.px) this.expiry.set(key, this.clock() + opts.px);
    else if (opts?.ex) this.expiry.set(key, this.clock() + opts.ex * 1000);
    else this.expiry.delete(key);
    return 'OK';
  }

  async del(...keys: string[]): Promise<number> {
    let n = 0;
    for (const k of keys) {
      for (const store of [this.strings, this.hashes, this.lists, this.zsets] as Map<string, unknown>[]) {
        if (store.delete(k)) n++;
      }
      this.expiry.delete(k);
    }
    return n;
  }

  async hget<T = unknown>(key: string, field: string): Promise<T | null> {
    return de<T>(this.hashes.get(key)?.get(field));
  }

  async hset(key: string, values: Record<string, unknown>): Promise<number> {
    const h = this.hashes.get(key) ?? new Map<string, string>();
    let added = 0;
    for (const [f, v] of Object.entries(values)) {
      if (!h.has(f)) added++;
      h.set(f, ser(v));
    }
    this.hashes.set(key, h);
    return added;
  }

  async hgetall<T extends Record<string, unknown> = Record<string, unknown>>(key: string): Promise<T | null> {
    const h = this.hashes.get(key);
    if (!h || !h.size) return null;
    return Object.fromEntries([...h].map(([f, v]) => [f, de(v)])) as T;
  }

  async mget<T extends unknown[] = unknown[]>(...keys: string[]): Promise<T> {
    const out: unknown[] = [];
    for (const k of keys) out.push(await this.get(k));
    return out as T;
  }

  async zadd(key: string, score: number, member: string): Promise<number> {
    const z = this.zsets.get(key) ?? new Map<string, number>();
    const fresh = !z.has(member);
    z.set(member, score);
    this.zsets.set(key, z);
    return fresh ? 1 : 0;
  }

  async zrange<T extends unknown[] = string[]>(key: string, start: number, stop: number): Promise<T> {
    const sorted = [...(this.zsets.get(key) ?? new Map<string, number>())].sort((x, y) => x[1] - y[1]).map(([m]) => de(m));
    return slice(sorted, start, stop) as T;
  }

  async lpush(key: string, ...values: unknown[]): Promise<number> {
    const l = this.lists.get(key) ?? [];
    for (const v of values) l.unshift(ser(v));
    this.lists.set(key, l);
    return l.length;
  }

  async ltrim(key: string, start: number, stop: number): Promise<'OK'> {
    const l = this.lists.get(key);
    if (l) this.lists.set(key, slice(l, start, stop));
    return 'OK';
  }

  async lrange<T = unknown>(key: string, start: number, stop: number): Promise<T[]> {
    return slice(this.lists.get(key) ?? [], start, stop).map((v) => de<T>(v) as T);
  }

  async lrem(key: string, count: number, value: unknown): Promise<number> {
    const l = this.lists.get(key);
    if (!l) return 0;
    const target = ser(value);
    let removed = 0;
    const keep: string[] = [];
    for (const v of l) {
      if (v === target && (count === 0 || removed < Math.abs(count))) removed++;
      else keep.push(v);
    }
    this.lists.set(key, keep);
    return removed;
  }
}

/** Découpe à la Redis (bornes inclusives, indices négatifs depuis la fin). */
function slice<T>(arr: T[], start: number, stop: number): T[] {
  const n = arr.length;
  const s = start < 0 ? Math.max(0, n + start) : start;
  const e = stop < 0 ? n + stop : Math.min(stop, n - 1);
  return e < s ? [] : arr.slice(s, e + 1);
}
