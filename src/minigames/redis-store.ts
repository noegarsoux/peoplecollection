/**
 * Version Upstash Redis du magasin de données.
 *
 * Lit les clés de la base (membres, cartes, noms) sans jamais les réécrire en entier :
 * les jetons d'un membre sont modifiés par un script Lua, donc sans risque d'écraser une
 * écriture faite au même moment par une autre route.
 */
import { K, newId, redis } from "../../lib/db.ts";
import type { Card } from "../../lib/game.ts";
import type { MemberLite, Scored, Store } from "./store.ts";

/**
 * Le membre est un JSON rangé dans un champ de hash : on remplace le nombre de jetons dans le
 * texte, sans décoder le JSON (le décodeur de Redis transformerait `"team": []` en objet).
 * Renvoie {1, nouveau solde}, {0, solde} si le solde est insuffisant, {-1} sans membre.
 */
const COINS_SCRIPT = `
local raw = redis.call('HGET', KEYS[1], ARGV[1])
if not raw then return {-1, 0} end
local s, e, num = string.find(raw, '"coins"%s*:%s*(-?%d+)')
if not s then return {-2, 0} end
local nextv = tonumber(num) + tonumber(ARGV[2])
if nextv < 0 then return {0, tonumber(num)} end
local updated = string.sub(raw, 1, e - string.len(num)) .. string.format('%d', nextv) .. string.sub(raw, e + 1)
redis.call('HSET', KEYS[1], ARGV[1], updated)
return {1, nextv}
`;

const CAPPED_SCRIPT = `
local cur = tonumber(redis.call('GET', KEYS[1]) or '0')
local want = tonumber(ARGV[1])
local grant = math.max(0, math.min(want, tonumber(ARGV[2]) - cur))
if ARGV[4] == '1' and grant < want then grant = 0 end
if grant > 0 then
  redis.call('INCRBY', KEYS[1], grant)
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
end
return grant
`;

/** Le client Upstash décode ce qu'il lit : un nom d'utilisateur « 123 » reviendrait en nombre. */
const text = (x: unknown) => String(x);

export class RedisStore implements Store {
  private db = () => redis();

  async members(gid: string): Promise<MemberLite[]> {
    const h = (await this.db().hgetall(K.members(gid))) as Record<string, MemberLite> | null;
    return Object.values(h ?? {}).map((m) => ({ userId: text(m.userId), coins: Number(m.coins) || 0, team: Array.isArray(m.team) ? m.team.map(text) : [] }));
  }
  async member(gid: string, uid: string): Promise<MemberLite | null> {
    const m = (await this.db().hget(K.members(gid), uid)) as MemberLite | null;
    return m ? { userId: text(m.userId), coins: Number(m.coins) || 0, team: Array.isArray(m.team) ? m.team.map(text) : [] } : null;
  }
  async usernames(ids: readonly string[]): Promise<Record<string, string>> {
    const uniq = [...new Set(ids.filter(Boolean))];
    if (!uniq.length) return {};
    const users = (await this.db().mget(...uniq.map(K.user))) as ({ id: string; username: string } | null)[];
    return Object.fromEntries(users.filter(Boolean).map((u) => [text(u!.id), text(u!.username)]));
  }
  async cards(gid: string): Promise<Card[]> {
    const ids = (await this.db().zrange(K.cards(gid), 0, -1, { rev: true })) as string[];
    if (!ids.length) return [];
    const cards = (await this.db().mget(...ids.map((id) => K.card(text(id))))) as (Card | null)[];
    return cards.filter(Boolean) as Card[];
  }
  async card(cid: string): Promise<Card | null> {
    return ((await this.db().get(K.card(cid))) as Card | null) ?? null;
  }
  async hiddenCardIds(gid: string): Promise<Set<string>> {
    // Clé du module social (cartes en attente d'accord). Absente tant qu'il n'est pas installé.
    const ids = (await this.db().hkeys(`group:${gid}:social:pending`)) as string[] | null;
    return new Set((ids ?? []).map(text));
  }
  async addCoins(gid: string, uid: string, delta: number): Promise<{ ok: boolean; coins: number }> {
    const [code, coins] = (await this.db().eval(COINS_SCRIPT, [K.members(gid)], [uid, String(Math.trunc(delta))])) as [number, number];
    return { ok: Number(code) === 1, coins: Number(coins) || 0 };
  }
  async pushFeed(gid: string, kind: string, message: string): Promise<void> {
    await this.db().lpush(K.feed(gid), { id: newId("e"), at: Date.now(), kind, text: message });
    await this.db().ltrim(K.feed(gid), 0, 149);
  }

  async get<T>(key: string): Promise<T | null> {
    return ((await this.db().get(key)) as T) ?? null;
  }
  async getMany<T>(keys: readonly string[]): Promise<(T | null)[]> {
    if (!keys.length) return [];
    return ((await this.db().mget(...keys)) as (T | null)[]).map((x) => x ?? null);
  }
  async set(key: string, value: unknown, ttlS?: number): Promise<void> {
    if (ttlS) await this.db().set(key, value, { ex: Math.ceil(ttlS) });
    else await this.db().set(key, value);
  }
  async setNX(key: string, value: unknown, ttlS: number): Promise<boolean> {
    return (await this.db().set(key, value, { nx: true, ex: Math.ceil(ttlS) })) !== null;
  }
  async del(key: string): Promise<void> {
    await this.db().del(key);
  }
  async incrCapped(key: string, amount: number, cap: number, ttlS: number, exact = false): Promise<number> {
    return Number(await this.db().eval(CAPPED_SCRIPT, [key], [String(amount), String(cap), String(Math.ceil(ttlS)), exact ? "1" : "0"])) || 0;
  }
  async incrBy(key: string, amount: number, ttlS?: number): Promise<number> {
    const next = await this.db().incrby(key, amount);
    if (ttlS && next === amount) await this.db().expire(key, Math.ceil(ttlS));
    return next;
  }

  async hget<T>(key: string, field: string): Promise<T | null> {
    return ((await this.db().hget(key, field)) as T) ?? null;
  }
  async hgetall<T>(key: string): Promise<Record<string, T>> {
    return ((await this.db().hgetall(key)) as Record<string, T> | null) ?? {};
  }
  async hset(key: string, field: string, value: unknown, ttlS?: number): Promise<void> {
    await this.db().hset(key, { [field]: value });
    if (ttlS) await this.db().expire(key, Math.ceil(ttlS));
  }
  async hsetNX(key: string, field: string, value: unknown, ttlS?: number): Promise<boolean> {
    const done = (await this.db().hsetnx(key, field, value)) === 1;
    if (done && ttlS) await this.db().expire(key, Math.ceil(ttlS));
    return done;
  }
  async hdel(key: string, field: string): Promise<void> {
    await this.db().hdel(key, field);
  }
  async hincrBy(key: string, field: string, amount: number): Promise<number> {
    return this.db().hincrby(key, field, amount);
  }

  async zadd(key: string, member: string, score: number, opts: { best?: boolean; ttlS?: number } = {}): Promise<void> {
    if (opts.best) await this.db().zadd(key, { gt: true }, { score, member });
    else await this.db().zadd(key, { score, member });
    if (opts.ttlS) await this.db().expire(key, Math.ceil(opts.ttlS));
  }
  async zincrBy(key: string, member: string, amount: number, ttlS?: number): Promise<number> {
    const next = Number(await this.db().zincrby(key, amount, member));
    if (ttlS) await this.db().expire(key, Math.ceil(ttlS));
    return next;
  }
  async zscore(key: string, member: string): Promise<number | null> {
    const s = await this.db().zscore(key, member);
    return s === null || s === undefined ? null : Number(s);
  }
  async ztop(key: string, count: number): Promise<Scored[]> {
    const flat = (await this.db().zrange(key, 0, count - 1, { rev: true, withScores: true })) as unknown[];
    const out: Scored[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) out.push({ member: text(flat[i]), score: Number(flat[i + 1]) });
    return out;
  }
  async zrem(key: string, member: string): Promise<void> {
    await this.db().zrem(key, member);
  }

  async lpushTrim(key: string, value: unknown, max: number): Promise<void> {
    await this.db().lpush(key, value);
    await this.db().ltrim(key, 0, max - 1);
  }
  async lrange<T>(key: string, start: number, stop: number): Promise<T[]> {
    return ((await this.db().lrange(key, start, stop)) as T[]) ?? [];
  }
}

/**
 * Efface tout ce que le module a enregistré pour un groupe.
 * À appeler quand un groupe est supprimé (voir README.md).
 */
export async function purgeGroup(gid: string): Promise<number> {
  const db = redis();
  let cursor = "0";
  let removed = 0;
  do {
    const [next, keys] = (await db.scan(cursor, { match: `mg:${gid}:*`, count: 200 })) as [string, string[]];
    cursor = String(next);
    if (keys.length) removed += await db.del(...keys);
  } while (cursor !== "0");
  return removed;
}
