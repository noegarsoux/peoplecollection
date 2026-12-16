/**
 * Accès aux données de la base (mêmes clés que app/api/[...path]/route.ts).
 * Lecture seule sauf : fil (pushFeed), membres (saveMember) et purge de carte.
 */
import { K, newId } from "@/lib/db";
import { FILM_MAX, currentFilms } from "@/lib/game";
import { type SocialCtx, runHook } from "./ctx";
import { fail } from "./errors";
import { S } from "./keys";
import type { BaseBattle, BaseFeedEvent, BaseGroup, BaseMember, BaseTrade, BaseUser, Card, Viewer } from "./types";

export { K, newId };

export async function getViewer(ctx: SocialCtx, uid: string | null): Promise<Viewer> {
  if (!uid) fail("unauthenticated", "Connecte-toi d'abord.");
  const u = await ctx.kv.get<BaseUser>(K.user(uid!));
  if (!u) fail("unauthenticated", "Session expirée, reconnecte-toi.");
  return { id: u!.id, username: u!.username };
}

export async function getGroup(ctx: SocialCtx, gid: string): Promise<BaseGroup | null> {
  if (!gid) return null;
  return ctx.kv.get<BaseGroup>(K.group(gid));
}

export function refreshMember(m: BaseMember, now: number): BaseMember {
  const f = currentFilms(m.films, m.filmsAt, now);
  return { ...m, films: f.films, filmsAt: f.filmsAt };
}

export async function getMember(ctx: SocialCtx, gid: string, uid: string): Promise<BaseMember | null> {
  const m = await ctx.kv.hget<BaseMember>(K.members(gid), uid);
  return m ? refreshMember(m, ctx.now()) : null;
}

/** Vérifie que la personne est membre du groupe ; renvoie groupe + membre. */
export async function requireMember(ctx: SocialCtx, viewer: Viewer, gid: string) {
  if (!gid) fail("invalid", "Groupe manquant.");
  const [group, member] = await Promise.all([getGroup(ctx, gid), getMember(ctx, gid, viewer.id)]);
  if (!group || !member) fail("forbidden", "Tu ne fais pas partie de ce groupe.");
  return { group: group!, member: member!, isAdmin: group!.ownerId === viewer.id };
}

export async function allMembers(ctx: SocialCtx, gid: string): Promise<BaseMember[]> {
  const h = await ctx.kv.hgetall<BaseMember>(K.members(gid));
  return Object.values(h).map((m) => refreshMember(m, ctx.now()));
}

export async function saveMember(ctx: SocialCtx, gid: string, m: BaseMember) {
  await ctx.kv.hset(K.members(gid), m.userId, m);
}

/** Même valeurs initiales que `newMember` de la base. */
export function newMember(userId: string, now: number): BaseMember {
  return { userId, coins: 100, elo: 1000, films: FILM_MAX, filmsAt: now, lastDaily: "", team: [], wins: 0, losses: 0, captures: 0, trades: 0, joinedAt: now };
}

/** Ajoute quelqu'un au groupe s'il n'y est pas déjà. Renvoie true si ajouté. */
export async function addMember(ctx: SocialCtx, gid: string, viewer: Viewer): Promise<boolean> {
  if (await ctx.kv.hget(K.members(gid), viewer.id)) return false;
  await saveMember(ctx, gid, newMember(viewer.id, ctx.now()));
  await ctx.kv.sadd(K.userGroups(viewer.id), gid);
  return true;
}

export async function getCard(ctx: SocialCtx, gid: string, cid: string): Promise<Card> {
  const card = cid ? await ctx.kv.get<Card>(K.card(cid)) : null;
  if (!card || card.groupId !== gid) fail("not_found", "Carte introuvable.");
  return card!;
}

export async function cardsOf(ctx: SocialCtx, gid: string): Promise<Card[]> {
  const ids = await ctx.kv.zmembersRev(K.cards(gid));
  if (!ids.length) return [];
  return (await ctx.kv.mget<Card>(ids.map(K.card))).filter(Boolean) as Card[];
}

/** Cartes créées entre deux instants (zset trié par createdAt), de la plus ancienne à la plus récente. */
export async function cardsBetween(ctx: SocialCtx, gid: string, from: number, to: number): Promise<Card[]> {
  const ids = await ctx.kv.zrangebyscore(K.cards(gid), from, to);
  if (!ids.length) return [];
  return (await ctx.kv.mget<Card>(ids.map(K.card))).filter(Boolean) as Card[];
}

export async function tradesOf(ctx: SocialCtx, gid: string): Promise<BaseTrade[]> {
  return Object.values(await ctx.kv.hgetall<BaseTrade>(K.trades(gid)));
}

export async function battlesOf(ctx: SocialCtx, gid: string): Promise<BaseBattle[]> {
  return ctx.kv.lrange<BaseBattle>(K.battles(gid), 0, 199);
}

export async function usernames(ctx: SocialCtx, ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter((x) => x && !x.startsWith("bot:")))];
  if (!uniq.length) return {};
  const users = await ctx.kv.mget<BaseUser>(uniq.map(K.user));
  return Object.fromEntries(users.filter(Boolean).map((u) => [u!.id, u!.username]));
}

export async function pushFeed(ctx: SocialCtx, gid: string, ev: Omit<BaseFeedEvent, "id" | "at">) {
  const full: BaseFeedEvent = { id: newId("e"), at: ctx.now(), ...ev };
  await ctx.kv.lpush(K.feed(gid), full);
  await ctx.kv.ltrim(K.feed(gid), 0, 149);
  return full;
}

/**
 * Supprime une carte et toutes ses traces : photo, équipes, échanges en attente,
 * annonces du marché, réactions liées, lien de revendication, édition limitée.
 * Reprend `deleteCard` de la base et y ajoute le nettoyage social.
 */
export async function purgeCard(ctx: SocialCtx, gid: string, card: Card) {
  if (card.photo) {
    try {
      await ctx.deletePhoto(card.photo);
    } catch (e) {
      console.error("suppression photo", e);
    }
  }
  await ctx.kv.del(K.card(card.id));
  await ctx.kv.zrem(K.cards(gid), card.id);
  for (const m of await allMembers(ctx, gid)) {
    if (m.team.includes(card.id)) await saveMember(ctx, gid, { ...m, team: m.team.filter((x) => x !== card.id) });
  }
  for (const t of await tradesOf(ctx, gid)) {
    if (t.status === "pending" && (t.give.includes(card.id) || t.take.includes(card.id))) {
      await ctx.kv.hset(K.trades(gid), t.id, { ...t, status: "failed", resolvedAt: ctx.now() });
    }
  }
  const listings = await ctx.kv.hgetall<{ id: string; cardId: string }>(S.listings(gid));
  for (const l of Object.values(listings)) if (l.cardId === card.id) await ctx.kv.hdel(S.listings(gid), l.id);
  // le fil de la base garde du texte : on retire les événements qui pointent vers la carte
  const feed = await ctx.kv.lrange<BaseFeedEvent>(K.feed(gid), 0, 149);
  if (feed.some((e) => e.cardId === card.id)) {
    const kept = feed.filter((e) => e.cardId !== card.id);
    await ctx.kv.del(K.feed(gid));
    if (kept.length) await ctx.kv.lpush(K.feed(gid), ...kept.reverse());
  }
  const token = await ctx.kv.get<string>(S.cardClaim(card.id));
  await ctx.kv.del(S.cardClaim(card.id), ...(token ? [S.claim(token)] : []));
  await ctx.kv.hdel(S.editions(gid), card.id);
  await ctx.kv.hdel(S.pending(gid), card.id);
  await runHook(() => ctx.hooks?.cardPurged?.(gid, card));
}

/** Verrou court (SET NX PX) pour sérialiser une opération sensible. */
export async function withLock<T>(ctx: SocialCtx, name: string, fn: () => Promise<T>, ttlMs = 8000): Promise<T> {
  const key = S.lock(name);
  if (!(await ctx.kv.set(key, ctx.now(), { nx: true, px: ttlMs }))) fail("conflict", "Action déjà en cours, réessaie dans une seconde.");
  try {
    return await fn();
  } finally {
    await ctx.kv.del(key);
  }
}

export const FILMS_MAX = FILM_MAX;
