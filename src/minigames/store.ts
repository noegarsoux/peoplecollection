/**
 * Accès aux données de L'Arrière-salle.
 *
 * Le service ne parle jamais à Redis directement : il passe par cette interface, qui a deux
 * versions. `RedisStore` (redis-store.ts) pour la production, `MemoryStore` (ici) pour les tests.
 * Les opérations dont dépendent des jetons sont atomiques dans les deux.
 */
import type { Card } from "../../lib/game.ts";

export type MemberLite = { userId: string; coins: number; team: string[] };

export type Scored = { member: string; score: number };

export interface Store {
  // --- Données de la base (lecture, sauf les jetons et le fil) ---------------
  members(gid: string): Promise<MemberLite[]>;
  member(gid: string, uid: string): Promise<MemberLite | null>;
  usernames(ids: readonly string[]): Promise<Record<string, string>>;
  cards(gid: string): Promise<Card[]>;
  card(cid: string): Promise<Card | null>;
  /** Cartes à ne pas montrer : en attente d'accord de la personne photographiée (module social). */
  hiddenCardIds(gid: string): Promise<Set<string>>;
  /**
   * Ajoute (ou retire) des jetons à un joueur, en une seule opération.
   * Un retrait qui passerait sous zéro est refusé : `ok` vaut false et rien ne change.
   */
  addCoins(gid: string, uid: string, delta: number): Promise<{ ok: boolean; coins: number }>;
  /** Annonce dans le fil d'actualité du groupe (celui de la base). */
  pushFeed(gid: string, kind: string, text: string): Promise<void>;

  // --- Clés du module ---------------------------------------------------------
  get<T>(key: string): Promise<T | null>;
  getMany<T>(keys: readonly string[]): Promise<(T | null)[]>;
  set(key: string, value: unknown, ttlS?: number): Promise<void>;
  /** Écrit seulement si la clé n'existe pas. Sert de verrou et de garantie « une seule fois ». */
  setNX(key: string, value: unknown, ttlS: number): Promise<boolean>;
  del(key: string): Promise<void>;
  /**
   * Compteur plafonné : ajoute au plus `amount` sans dépasser `cap`, et renvoie ce qui a été
   * réellement ajouté. Avec `exact`, c'est tout ou rien.
   */
  incrCapped(key: string, amount: number, cap: number, ttlS: number, exact?: boolean): Promise<number>;
  incrBy(key: string, amount: number, ttlS?: number): Promise<number>;

  hget<T>(key: string, field: string): Promise<T | null>;
  hgetall<T>(key: string): Promise<Record<string, T>>;
  hset(key: string, field: string, value: unknown, ttlS?: number): Promise<void>;
  hsetNX(key: string, field: string, value: unknown, ttlS?: number): Promise<boolean>;
  hdel(key: string, field: string): Promise<void>;
  hincrBy(key: string, field: string, amount: number): Promise<number>;

  /** Classement : avec `best`, le score n'est remplacé que s'il est meilleur. */
  zadd(key: string, member: string, score: number, opts?: { best?: boolean; ttlS?: number }): Promise<void>;
  zincrBy(key: string, member: string, amount: number, ttlS?: number): Promise<number>;
  zscore(key: string, member: string): Promise<number | null>;
  /** Les meilleurs scores d'abord. */
  ztop(key: string, count: number): Promise<Scored[]>;
  zrem(key: string, member: string): Promise<void>;

  lpushTrim(key: string, value: unknown, max: number): Promise<void>;
  lrange<T>(key: string, start: number, stop: number): Promise<T[]>;
}

// ---------------------------------------------------------------------------
// Version en mémoire, pour les tests

type Entry = { value: unknown; expiresAt: number | null };

const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

export class MemoryStore implements Store {
  now: () => number;
  private kv = new Map<string, Entry>();
  base = {
    members: new Map<string, Map<string, MemberLite>>(),
    usernames: new Map<string, string>(),
    cards: new Map<string, Card[]>(),
    hidden: new Map<string, Set<string>>(),
    feed: [] as { gid: string; kind: string; text: string }[],
  };

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  // Données de la base
  seed(gid: string, members: { id: string; username: string; coins?: number; team?: string[] }[], cards: Card[]) {
    this.base.members.set(gid, new Map(members.map((m) => [m.id, { userId: m.id, coins: m.coins ?? 100, team: m.team ?? [] }])));
    for (const m of members) this.base.usernames.set(m.id, m.username);
    this.base.cards.set(gid, cards);
  }
  async members(gid: string) {
    return [...(this.base.members.get(gid)?.values() ?? [])].map(clone);
  }
  async member(gid: string, uid: string) {
    return clone(this.base.members.get(gid)?.get(uid) ?? null);
  }
  async usernames(ids: readonly string[]) {
    return Object.fromEntries(ids.filter((id) => this.base.usernames.has(id)).map((id) => [id, this.base.usernames.get(id)!]));
  }
  async cards(gid: string) {
    return clone(this.base.cards.get(gid) ?? []);
  }
  async card(cid: string) {
    for (const list of this.base.cards.values()) {
      const found = list.find((c) => c.id === cid);
      if (found) return clone(found);
    }
    return null;
  }
  async hiddenCardIds(gid: string) {
    return new Set(this.base.hidden.get(gid) ?? []);
  }
  async addCoins(gid: string, uid: string, delta: number) {
    const m = this.base.members.get(gid)?.get(uid);
    if (!m) return { ok: false, coins: 0 };
    if (m.coins + delta < 0) return { ok: false, coins: m.coins };
    m.coins += delta;
    return { ok: true, coins: m.coins };
  }
  async pushFeed(gid: string, kind: string, text: string) {
    this.base.feed.unshift({ gid, kind, text });
  }

  // Clés du module
  private live(key: string): Entry | undefined {
    const e = this.kv.get(key);
    if (e && e.expiresAt !== null && e.expiresAt <= this.now()) {
      this.kv.delete(key);
      return undefined;
    }
    return e;
  }
  private put(key: string, value: unknown, ttlS?: number, keepTtl = false) {
    const prev = keepTtl ? this.live(key) : undefined;
    this.kv.set(key, { value, expiresAt: ttlS ? this.now() + ttlS * 1000 : (prev?.expiresAt ?? null) });
  }
  private coll<T>(key: string, make: () => T): T {
    const e = this.live(key);
    if (e) return e.value as T;
    const value = make();
    this.kv.set(key, { value, expiresAt: null });
    return value;
  }
  private touch(key: string, ttlS?: number) {
    const e = this.kv.get(key);
    if (e && ttlS) e.expiresAt = this.now() + ttlS * 1000;
  }

  async get<T>(key: string) {
    return clone((this.live(key)?.value as T) ?? null);
  }
  async getMany<T>(keys: readonly string[]) {
    return keys.map((k) => clone((this.live(k)?.value as T) ?? null));
  }
  async set(key: string, value: unknown, ttlS?: number) {
    this.put(key, clone(value), ttlS);
  }
  async setNX(key: string, value: unknown, ttlS: number) {
    if (this.live(key)) return false;
    this.put(key, clone(value), ttlS);
    return true;
  }
  async del(key: string) {
    this.kv.delete(key);
  }
  async incrCapped(key: string, amount: number, cap: number, ttlS: number, exact = false) {
    const cur = Number(this.live(key)?.value ?? 0);
    let grant = Math.max(0, Math.min(amount, cap - cur));
    if (exact && grant < amount) grant = 0;
    if (grant > 0) this.put(key, cur + grant, ttlS);
    return grant;
  }
  async incrBy(key: string, amount: number, ttlS?: number) {
    const next = Number(this.live(key)?.value ?? 0) + amount;
    this.put(key, next, ttlS, true);
    return next;
  }

  async hget<T>(key: string, field: string) {
    return clone((this.coll(key, () => new Map<string, unknown>()).get(field) as T) ?? null);
  }
  async hgetall<T>(key: string) {
    return Object.fromEntries([...this.coll(key, () => new Map<string, unknown>())].map(([k, v]) => [k, clone(v as T)]));
  }
  async hset(key: string, field: string, value: unknown, ttlS?: number) {
    this.coll(key, () => new Map<string, unknown>()).set(field, clone(value));
    this.touch(key, ttlS);
  }
  async hsetNX(key: string, field: string, value: unknown, ttlS?: number) {
    const h = this.coll(key, () => new Map<string, unknown>());
    if (h.has(field)) return false;
    h.set(field, clone(value));
    this.touch(key, ttlS);
    return true;
  }
  async hdel(key: string, field: string) {
    this.coll(key, () => new Map<string, unknown>()).delete(field);
  }
  async hincrBy(key: string, field: string, amount: number) {
    const h = this.coll(key, () => new Map<string, unknown>());
    const next = Number(h.get(field) ?? 0) + amount;
    h.set(field, next);
    return next;
  }

  async zadd(key: string, member: string, score: number, opts: { best?: boolean; ttlS?: number } = {}) {
    const z = this.coll(key, () => new Map<string, number>());
    const cur = z.get(member);
    if (!(opts.best && cur !== undefined && cur >= score)) z.set(member, score);
    this.touch(key, opts.ttlS);
  }
  async zincrBy(key: string, member: string, amount: number, ttlS?: number) {
    const z = this.coll(key, () => new Map<string, number>());
    const next = (z.get(member) ?? 0) + amount;
    z.set(member, next);
    this.touch(key, ttlS);
    return next;
  }
  async zscore(key: string, member: string) {
    return this.coll(key, () => new Map<string, number>()).get(member) ?? null;
  }
  async ztop(key: string, count: number) {
    return [...this.coll(key, () => new Map<string, number>())]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => b.score - a.score || (a.member < b.member ? 1 : -1))
      .slice(0, count);
  }
  async zrem(key: string, member: string) {
    this.coll(key, () => new Map<string, number>()).delete(member);
  }

  async lpushTrim(key: string, value: unknown, max: number) {
    const l = this.coll(key, () => [] as unknown[]);
    l.unshift(clone(value));
    l.length = Math.min(l.length, max);
  }
  async lrange<T>(key: string, start: number, stop: number) {
    const l = this.coll(key, () => [] as unknown[]);
    return clone(l.slice(start, stop < 0 ? undefined : stop + 1)) as T[];
  }
}
