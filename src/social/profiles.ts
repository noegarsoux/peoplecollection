/**
 * Collections des autres : profils de joueur, vitrine épinglée et galerie des
 * cartes les plus rares du groupe. Tout reste privé au groupe.
 */
import { RARITIES, TYPES, cardPower, collectionScore, rarityIndex, rarityOf } from "@/lib/game";
import { allMembers, cardsOf, getMember, requireMember, usernames } from "./base";
import type { SocialCtx } from "./ctx";
import { assert, fail } from "./errors";
import { S } from "./keys";
import { getPrivacyMany, visibleCards } from "./privacy";
import type { Card, CardEdition, Party, PartyAward, Viewer } from "./types";
import { unique } from "./util";

export const SHOWCASE_MAX = 3;

/** Carte telle que l'envoie la base au navigateur (photo servie par /api/photo, masquée si signalée). */
export type PublicCard = Card & { photo: string | null; edition?: CardEdition | null; pendingConsent?: boolean };

function toPublic(c: Card & { pendingConsent?: boolean }, gid: string, isAdmin: boolean, editions: Record<string, CardEdition>): PublicCard {
  return {
    ...c,
    photo: c.photo ? (c.reported && !isAdmin ? "hidden" : `/api/photo/${c.id}?g=${gid}`) : null,
    edition: editions[c.id] ?? null,
  };
}

/** Ordre « vitrine » : rareté, puis holo, puis édition or, puis puissance. */
export function prestige(c: Card, editions: Record<string, CardEdition> = {}): number {
  return rarityIndex(c.rarity) * 1e6 + (c.holo ? 5e5 : 0) + (editions[c.id]?.gold ? 2.5e5 : editions[c.id] ? 1e5 : 0) + cardPower(c);
}

const byRarity = (cards: Card[]) => RARITIES.map((r) => ({ rarity: r.id, label: r.label, count: cards.filter((c) => c.rarity === r.id).length }));

async function groupCards(ctx: SocialCtx, gid: string, viewerId: string) {
  const [cards, editions] = await Promise.all([cardsOf(ctx, gid), ctx.kv.hgetall<CardEdition>(S.editions(gid))]);
  return { cards: await visibleCards(ctx, gid, viewerId, cards), editions };
}

/** Annuaire : chaque membre avec la taille et le joyau de sa collection. */
export async function collections(ctx: SocialCtx, viewer: Viewer, gid: string) {
  const { isAdmin } = await requireMember(ctx, viewer, gid);
  const [members, { cards, editions }, showcases] = await Promise.all([
    allMembers(ctx, gid),
    groupCards(ctx, gid, viewer.id),
    ctx.kv.hgetall<string[]>(S.showcase(gid)),
  ]);
  const names = await usernames(ctx, members.map((m) => m.userId));
  const rows = members.map((m) => {
    const mine = cards.filter((c) => c.ownerId === m.userId).sort((a, b) => prestige(b, editions) - prestige(a, editions));
    const pinned = (showcases[m.userId] ?? []).map((id) => mine.find((c) => c.id === id)).filter(Boolean) as Card[];
    const jewel = pinned[0] ?? mine[0] ?? null;
    return {
      userId: m.userId,
      username: names[m.userId] ?? "Ancien joueur",
      isMe: m.userId === viewer.id,
      cardCount: mine.length,
      score: collectionScore(mine),
      holo: mine.filter((c) => c.holo).length,
      rare: mine.filter((c) => rarityIndex(c.rarity) >= 3).length,
      byRarity: byRarity(mine),
      jewel: jewel ? toPublic(jewel, gid, isAdmin, editions) : null,
    };
  });
  return rows.sort((a, b) => b.score - a.score || b.cardCount - a.cardCount);
}

/** Profil complet d'un membre : stats, vitrine, collection, trophées de soirée. */
export async function profile(ctx: SocialCtx, viewer: Viewer, gid: string, uid: string) {
  const { isAdmin } = await requireMember(ctx, viewer, gid);
  const member = await getMember(ctx, gid, uid);
  if (!member) fail("not_found", "Ce joueur n'est pas (ou plus) dans le groupe.");
  const [{ cards, editions }, pinnedIds, names, privacy] = await Promise.all([
    groupCards(ctx, gid, viewer.id),
    ctx.kv.hget<string[]>(S.showcase(gid), uid),
    usernames(ctx, [uid]),
    getPrivacyMany(ctx, [uid]),
  ]);
  const mine = cards.filter((c) => c.ownerId === uid).sort((a, b) => prestige(b, editions) - prestige(a, editions));
  const showcase = (pinnedIds ?? []).map((id) => mine.find((c) => c.id === id)).filter(Boolean) as Card[];
  const groupScores = (await collections(ctx, viewer, gid)).map((r) => r.userId);

  // trophées gagnés dans les soirées du groupe
  const pids = (await ctx.kv.zrevrange(S.parties(gid), 0, 49)).map((x) => x.member);
  const parties = pids.length ? ((await ctx.kv.mget<Party>(pids.map(S.party))).filter(Boolean) as Party[]) : [];
  const trophies: (PartyAward & { partyName: string; at: number })[] = parties.flatMap((p) =>
    (p.awards ?? []).filter((a) => a.userId === uid).map((a) => ({ ...a, partyName: p.name, at: p.endedAt ?? p.endsAt })),
  );

  const subjects = unique(mine.map((c) => c.subjectUserId || c.nickname.trim().toLowerCase()));
  const appearances = privacy[uid].showInStarBoard ? cards.filter((c) => c.subjectUserId === uid).length : null;
  const partyPoints = (await ctx.kv.zscore(S.partyPoints(gid), uid)) ?? 0;

  return {
    user: { id: uid, username: names[uid] ?? "Ancien joueur", isMe: uid === viewer.id, joinedAt: member!.joinedAt },
    rank: groupScores.indexOf(uid) + 1,
    stats: {
      cardCount: mine.length,
      score: collectionScore(mine),
      holo: mine.filter((c) => c.holo).length,
      editions: mine.filter((c) => editions[c.id]).length,
      captures: member!.captures,
      trades: member!.trades,
      elo: member!.elo,
      wins: member!.wins,
      losses: member!.losses,
      partyPoints,
      distinctPeople: subjects.length,
      appearances,
      typesOwned: TYPES.filter((t) => mine.some((c) => c.type === t)).length,
      typesTotal: TYPES.length,
      bestRarity: mine[0] ? rarityOf(mine[0].rarity).label : null,
    },
    byRarity: byRarity(mine),
    showcase: showcase.map((c) => toPublic(c, gid, isAdmin, editions)),
    cards: mine.map((c) => toPublic(c, gid, isAdmin, editions)),
    trophies: trophies.sort((a, b) => b.at - a.at),
  };
}

/** Épingle jusqu'à 3 de ses cartes en vitrine (ordre conservé). */
export async function setShowcase(ctx: SocialCtx, viewer: Viewer, gid: string, cardIds: unknown) {
  await requireMember(ctx, viewer, gid);
  const ids = unique((Array.isArray(cardIds) ? cardIds : []).map(String)).slice(0, SHOWCASE_MAX);
  const { cards } = await groupCards(ctx, gid, viewer.id);
  for (const id of ids) {
    const c = cards.find((x) => x.id === id);
    assert(c && c.ownerId === viewer.id, "forbidden", "Tu ne peux épingler que tes propres cartes.");
  }
  await ctx.kv.hset(S.showcase(gid), viewer.id, ids);
  return { showcase: ids };
}

/** Galerie des cartes les plus prestigieuses du groupe, filtrable par rareté. */
export async function rarest(ctx: SocialCtx, viewer: Viewer, gid: string, opts: { minRarity?: string | null; limit?: number } = {}) {
  const { isAdmin } = await requireMember(ctx, viewer, gid);
  const { cards, editions } = await groupCards(ctx, gid, viewer.id);
  const min = opts.minRarity ? rarityIndex(opts.minRarity) : 0;
  const top = cards
    .filter((c) => !c.pendingConsent && rarityIndex(c.rarity) >= min)
    .sort((a, b) => prestige(b, editions) - prestige(a, editions))
    .slice(0, Math.min(60, opts.limit ?? 24));
  const names = await usernames(ctx, top.flatMap((c) => [c.ownerId, c.creatorId]));
  return {
    totals: byRarity(cards.filter((c) => !c.pendingConsent)),
    cards: top.map((c) => ({ ...toPublic(c, gid, isAdmin, editions), ownerName: names[c.ownerId] ?? "?", creatorName: names[c.creatorId] ?? "?" })),
  };
}
