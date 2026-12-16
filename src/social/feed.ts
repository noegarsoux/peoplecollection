/** Fil d'activité enrichi : réactions emoji et commentaires sur les événements de la base. */
import { K } from "@/lib/db";
import { newId } from "./base";
import type { SocialCtx } from "./ctx";
import { assert, fail } from "./errors";
import { S } from "./keys";
import { pendingCardIds } from "./privacy";
import { type BaseFeedEvent, type FeedComment, type FeedItem, REACTIONS, type Reaction, type Viewer } from "./types";
import { cleanText } from "./util";

type ReactionMap = Partial<Record<Reaction, string[]>>;

export async function feed(ctx: SocialCtx, gid: string, viewerId: string, limit = 50): Promise<FeedItem[]> {
  const [events, reactions, comments, pending] = await Promise.all([
    ctx.kv.lrange<BaseFeedEvent>(K.feed(gid), 0, Math.min(limit, 150) - 1),
    ctx.kv.hgetall<ReactionMap>(S.reactions(gid)),
    ctx.kv.hgetall<FeedComment[]>(S.comments(gid)),
    pendingCardIds(ctx, gid),
  ]);
  return events
    .filter((e) => !e.cardId || !pending.has(e.cardId))
    .map((e) => {
      const r = reactions[e.id] ?? {};
      return {
        ...e,
        reactions: REACTIONS.map((emoji) => ({ emoji, count: r[emoji]?.length ?? 0, mine: r[emoji]?.includes(viewerId) ?? false })).filter((x) => x.count > 0),
        comments: comments[e.id] ?? [],
      };
    });
}

async function eventExists(ctx: SocialCtx, gid: string, eventId: string) {
  const events = await ctx.kv.lrange<BaseFeedEvent>(K.feed(gid), 0, 149);
  return events.some((e) => e.id === eventId);
}

/** Ajoute ou retire une réaction (bascule). */
export async function toggleReaction(ctx: SocialCtx, viewer: Viewer, gid: string, eventId: string, emoji: string) {
  if (!REACTIONS.includes(emoji as Reaction)) fail("invalid", "Réaction inconnue.");
  assert(await eventExists(ctx, gid, eventId), "not_found", "Événement introuvable.");
  const cur = (await ctx.kv.hget<ReactionMap>(S.reactions(gid), eventId)) ?? {};
  const list = new Set(cur[emoji as Reaction] ?? []);
  if (list.has(viewer.id)) list.delete(viewer.id);
  else list.add(viewer.id);
  cur[emoji as Reaction] = [...list];
  await ctx.kv.hset(S.reactions(gid), eventId, cur);
  return { emoji, count: list.size, mine: list.has(viewer.id) };
}

export async function addComment(ctx: SocialCtx, viewer: Viewer, gid: string, eventId: string, text: unknown) {
  const clean = cleanText(text, 200);
  assert(clean.length > 0, "invalid", "Commentaire vide.");
  assert(await eventExists(ctx, gid, eventId), "not_found", "Événement introuvable.");
  const cur = (await ctx.kv.hget<FeedComment[]>(S.comments(gid), eventId)) ?? [];
  const recentMine = cur.filter((c) => c.userId === viewer.id && ctx.now() - c.at < 10_000);
  assert(recentMine.length === 0, "rate_limited", "Doucement ! Un commentaire toutes les 10 secondes.");
  const comment: FeedComment = { id: newId("m"), userId: viewer.id, username: viewer.username, text: clean, at: ctx.now() };
  await ctx.kv.hset(S.comments(gid), eventId, [...cur, comment].slice(-30));
  return comment;
}

export async function deleteComment(ctx: SocialCtx, viewer: Viewer, gid: string, eventId: string, commentId: string, isAdmin: boolean) {
  const cur = (await ctx.kv.hget<FeedComment[]>(S.comments(gid), eventId)) ?? [];
  const c = cur.find((x) => x.id === commentId);
  if (!c) fail("not_found", "Commentaire introuvable.");
  assert(c!.userId === viewer.id || isAdmin, "forbidden", "Tu ne peux supprimer que tes commentaires.");
  await ctx.kv.hset(S.comments(gid), eventId, cur.filter((x) => x.id !== commentId));
  return { ok: true };
}

/** Nettoie réactions et commentaires des événements sortis du fil (150 max). */
export async function pruneSocialFeed(ctx: SocialCtx, gid: string) {
  const live = new Set((await ctx.kv.lrange<BaseFeedEvent>(K.feed(gid), 0, 149)).map((e) => e.id));
  for (const key of [S.reactions(gid), S.comments(gid)]) {
    const stale = Object.keys(await ctx.kv.hgetall(key)).filter((id) => !live.has(id));
    if (stale.length) await ctx.kv.hdel(key, ...stale);
  }
}
