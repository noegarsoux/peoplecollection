import { deletePhoto } from '@/lib/photos';
import { K, newId, redis } from '@/lib/db';
import type { EcoCard } from './cards';
import type { EconomyStore } from './store';
import type { PlayerProgress, Rarity } from './types';

/** Clés Redis propres à l'économie (préfixe `eco:`). */
export const EK = {
  profile: (gid: string, uid: string) => `eco:${gid}:player:${uid}`,
  rarity: (gid: string, season: number, r: Rarity) => `eco:${gid}:s${season}:rarity:${r}`,
  board: (gid: string, season: number) => `eco:${gid}:s${season}:board`,
};

/** Écriture conditionnelle sur le numéro de version (pas de WATCH en REST, donc Lua). */
const CAS = `
local cur = redis.call('GET', KEYS[1])
local expected = tonumber(ARGV[1])
if cur then
  local ok, obj = pcall(cjson.decode, cur)
  if not ok or tonumber(obj.version) ~= expected then return 0 end
elseif expected ~= 0 then
  return 0
end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;

type Member = { userId: string; coins: number; team: string[]; [k: string]: unknown };
type Trade = { id: string; status: string; give: string[]; take: string[]; [k: string]: unknown };

export class RedisEconomyStore implements EconomyStore {
  private db = () => redis();

  async loadProfile(gid: string, uid: string) {
    return ((await this.db().get(EK.profile(gid, uid))) as PlayerProgress | null) ?? null;
  }

  async saveProfile(p: PlayerProgress, expected: number) {
    const res = await this.db().eval(CAS, [EK.profile(p.groupId, p.playerId)], [String(expected), JSON.stringify(p)]);
    return Number(res) === 1;
  }

  private async member(gid: string, uid: string) {
    return ((await this.db().hget(K.members(gid), uid)) as Member | null) ?? null;
  }

  async addCoins(gid: string, uid: string, delta: number) {
    if (!delta) return true;
    const m = await this.member(gid, uid);
    if (!m || m.coins + delta < 0) return false;
    // Même schéma lecture-écriture que la base (saveMember).
    await this.db().hset(K.members(gid), { [uid]: { ...m, coins: m.coins + delta } });
    return true;
  }

  async getCoins(gid: string, uid: string) {
    return (await this.member(gid, uid))?.coins ?? null;
  }

  async reserveRarity(gid: string, season: number, r: Rarity, cap: number) {
    const key = EK.rarity(gid, season, r);
    const n = await this.db().incr(key);
    if (n === 1) await this.db().expire(key, 60 * 60 * 24 * 120);
    if (n > cap) {
      await this.db().decr(key);
      return false;
    }
    return true;
  }

  async rarityCount(gid: string, season: number, r: Rarity) {
    return Number((await this.db().get(EK.rarity(gid, season, r))) ?? 0);
  }

  async addSeasonPoints(gid: string, season: number, uid: string, delta: number) {
    if (delta) await this.db().zincrby(EK.board(gid, season), delta, uid);
  }

  async leaderboard(gid: string, season: number, limit: number) {
    const raw = (await this.db().zrange(EK.board(gid, season), 0, limit - 1, { rev: true, withScores: true })) as (string | number)[];
    const out: { playerId: string; points: number }[] = [];
    for (let i = 0; i < raw.length; i += 2) out.push({ playerId: String(raw[i]), points: Number(raw[i + 1]) });
    return out;
  }

  async getCard(cid: string) {
    return ((await this.db().get(K.card(cid))) as EcoCard | null) ?? null;
  }

  async saveCard(card: EcoCard) {
    await this.db().set(K.card(card.id), card);
  }

  /** Même nettoyage que `deleteCard` de la base. */
  async retireCard(card: EcoCard) {
    const gid = card.groupId;
    if (card.photo) {
      try {
        await deletePhoto(card.photo);
      } catch (e) {
        console.error('économie : suppression photo', e);
      }
    }
    await this.db().del(K.card(card.id));
    await this.db().zrem(K.cards(gid), card.id);
    const members = ((await this.db().hgetall(K.members(gid))) as Record<string, Member> | null) ?? {};
    for (const m of Object.values(members)) {
      if (m.team?.includes(card.id)) await this.db().hset(K.members(gid), { [m.userId]: { ...m, team: m.team.filter((x) => x !== card.id) } });
    }
    const trades = ((await this.db().hgetall(K.trades(gid))) as Record<string, Trade> | null) ?? {};
    for (const t of Object.values(trades)) {
      if (t.status === 'pending' && (t.give.includes(card.id) || t.take.includes(card.id)))
        await this.db().hset(K.trades(gid), { [t.id]: { ...t, status: 'failed', resolvedAt: Date.now() } });
    }
  }

  async feed(gid: string, kind: string, text: string, cardId?: string) {
    await this.db().lpush(K.feed(gid), { id: newId('e'), at: Date.now(), kind, text, ...(cardId ? { cardId } : {}) });
    await this.db().ltrim(K.feed(gid), 0, 149);
  }
}
