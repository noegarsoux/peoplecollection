/**
 * Marché du groupe et négociation.
 * - Annonces : « je mets cette carte à l'échange, j'aimerais une Rare ou 80 jetons ».
 * - Offres : répondre à une annonce crée un échange classique de la base (lié à l'annonce).
 * - Contre-offres : refuser un échange en proposant autre chose en retour.
 * - Expiration : les propositions restées sans réponse 3 jours sont annulées.
 * Les échanges eux-mêmes sont acceptés par la route de la base (POST trades/:id).
 */
import { K } from "@/lib/db";
import { type RarityId, rarityIndex, rarityOf } from "@/lib/game";
import { getCard, getMember, newId, requireMember, tradesOf, usernames } from "./base";
import { type SocialCtx, runHook } from "./ctx";
import { assert, fail } from "./errors";
import { S } from "./keys";
import { pendingCardIds } from "./privacy";
import type { BaseTrade, Card, Listing, Viewer } from "./types";
import { DAY, cleanText, unique } from "./util";

export const LISTING_TTL = 7 * DAY;
export const TRADE_TTL = 3 * DAY;
const MAX_LISTINGS_PER_USER = 6;

async function tradableCard(ctx: SocialCtx, gid: string, cid: string, ownerId: string, pending: Set<string>): Promise<Card> {
  const card = await getCard(ctx, gid, cid);
  assert(card.ownerId === ownerId, "forbidden", `${card.nickname} n'appartient pas à la bonne personne.`);
  assert(!pending.has(cid), "conflict", `${card.nickname} attend encore l'accord de la personne photographiée.`);
  assert(!card.reported, "conflict", `${card.nickname} a été signalée : impossible de l'échanger pour l'instant.`);
  return card;
}

function isOpen(l: Listing, card: Card | null, now: number) {
  return l.status === "open" && l.expiresAt > now && card !== null && card.ownerId === l.sellerId;
}

export async function listListings(ctx: SocialCtx, gid: string) {
  const all = Object.values(await ctx.kv.hgetall<Listing>(S.listings(gid)));
  if (!all.length) return [];
  const cards = await ctx.kv.mget<Card>(all.map((l) => K.card(l.cardId)));
  const byId = new Map(all.map((l, i) => [l.id, cards[i]]));
  const now = ctx.now();
  const stale = all.filter((l) => !isOpen(l, byId.get(l.id) ?? null, now)).map((l) => l.id);
  if (stale.length) await ctx.kv.hdel(S.listings(gid), ...stale);
  const open = all.filter((l) => !stale.includes(l.id));
  const names = await usernames(ctx, open.map((l) => l.sellerId));
  return open
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((l) => ({ ...l, sellerName: names[l.sellerId] ?? "?", card: byId.get(l.id)!, minRarityLabel: l.minRarity ? rarityOf(l.minRarity).label : null }));
}

export async function createListing(
  ctx: SocialCtx,
  viewer: Viewer,
  input: { groupId: string; cardId: string; wish?: unknown; minRarity?: unknown; wantCoins?: unknown },
): Promise<Listing> {
  const gid = String(input.groupId ?? "");
  await requireMember(ctx, viewer, gid);
  const pending = await pendingCardIds(ctx, gid);
  const card = await tradableCard(ctx, gid, String(input.cardId ?? ""), viewer.id, pending);
  const existing = Object.values(await ctx.kv.hgetall<Listing>(S.listings(gid)));
  assert(!existing.some((l) => l.cardId === card.id && l.status === "open"), "conflict", "Cette carte est déjà sur le marché.");
  assert(existing.filter((l) => l.sellerId === viewer.id && l.status === "open").length < MAX_LISTINGS_PER_USER, "invalid", `${MAX_LISTINGS_PER_USER} annonces maximum à la fois.`);
  const minRarity = typeof input.minRarity === "string" && rarityOf(input.minRarity).id === input.minRarity ? (input.minRarity as RarityId) : null;
  const wantCoins = Math.max(0, Math.floor(Number(input.wantCoins) || 0)) || null;
  const listing: Listing = {
    id: newId("l"),
    groupId: gid,
    sellerId: viewer.id,
    cardId: card.id,
    wish: cleanText(input.wish, 120),
    minRarity,
    wantCoins,
    createdAt: ctx.now(),
    expiresAt: ctx.now() + LISTING_TTL,
    status: "open",
  };
  await ctx.kv.hset(S.listings(gid), listing.id, listing);
  return listing;
}

export async function closeListing(ctx: SocialCtx, viewer: Viewer, gid: string, listingId: string, isAdmin: boolean) {
  const l = await ctx.kv.hget<Listing>(S.listings(gid), listingId);
  if (!l) fail("not_found", "Annonce introuvable.");
  assert(l!.sellerId === viewer.id || isAdmin, "forbidden", "Ce n'est pas ton annonce.");
  await ctx.kv.hdel(S.listings(gid), listingId);
  return { ok: true };
}

async function saveTrade(ctx: SocialCtx, gid: string, t: BaseTrade) {
  await ctx.kv.hset(K.trades(gid), t.id, t);
  return t;
}

/** Enregistre une nouvelle proposition et prévient le reste du jeu (alerte au destinataire). */
async function proposed(ctx: SocialCtx, gid: string, viewer: Viewer, t: BaseTrade) {
  await saveTrade(ctx, gid, t);
  await runHook(() => ctx.hooks?.tradeProposed?.(gid, t, viewer.username));
  return t;
}

/** Répondre à une annonce : je donne des cartes et/ou des jetons, je prends la carte annoncée. */
export async function offerOnListing(
  ctx: SocialCtx,
  viewer: Viewer,
  input: { groupId: string; listingId: string; give?: unknown; coins?: unknown; message?: unknown },
): Promise<BaseTrade> {
  const gid = String(input.groupId ?? "");
  const { member } = await requireMember(ctx, viewer, gid);
  const l = await ctx.kv.hget<Listing>(S.listings(gid), String(input.listingId ?? ""));
  if (!l) fail("not_found", "Annonce introuvable.");
  const listing = l!;
  assert(listing.sellerId !== viewer.id, "invalid", "C'est ta propre annonce.");
  const pending = await pendingCardIds(ctx, gid);
  const target = await getCard(ctx, gid, listing.cardId);
  assert(isOpen(listing, target, ctx.now()), "conflict", "Cette annonce n'est plus disponible.");
  const giveIds = unique((Array.isArray(input.give) ? input.give : []).map(String)).slice(0, 5);
  const give = await Promise.all(giveIds.map((id) => tradableCard(ctx, gid, id, viewer.id, pending)));
  const coins = Math.max(0, Math.floor(Number(input.coins) || 0));
  assert(give.length > 0 || coins > 0, "invalid", "Propose au moins une carte ou des jetons.");
  assert(coins <= member.coins, "invalid", "Tu n'as pas assez de jetons.");
  const rarityOk = !listing.minRarity || give.some((c) => rarityIndex(c.rarity) >= rarityIndex(listing.minRarity!));
  const coinsOk = !listing.wantCoins || coins >= listing.wantCoins;
  const wishOk = listing.minRarity && listing.wantCoins ? rarityOk || coinsOk : rarityOk && coinsOk;
  assert(wishOk, "invalid", listing.minRarity && listing.wantCoins
    ? `Il faut au moins une carte ${rarityOf(listing.minRarity).label} ou ${listing.wantCoins} jetons.`
    : listing.minRarity
      ? `Il faut au moins une carte ${rarityOf(listing.minRarity).label} ou mieux.`
      : `Il faut au moins ${listing.wantCoins} jetons.`);
  const already = (await tradesOf(ctx, gid)).find((t) => t.status === "pending" && t.from === viewer.id && t.listingId === listing.id);
  assert(!already, "conflict", "Tu as déjà une offre en cours sur cette annonce.");
  return proposed(ctx, gid, viewer, {
    id: newId("t"),
    from: viewer.id,
    to: listing.sellerId,
    give: giveIds,
    take: [listing.cardId],
    coinsGive: coins,
    coinsTake: 0,
    message: cleanText(input.message, 140),
    status: "pending",
    createdAt: ctx.now(),
    listingId: listing.id,
  });
}

/** Contre-offre : refuse l'échange reçu et propose autre chose à la même personne. */
export async function counterTrade(
  ctx: SocialCtx,
  viewer: Viewer,
  input: { groupId: string; tradeId: string; give?: unknown; take?: unknown; coinsGive?: unknown; coinsTake?: unknown; message?: unknown },
): Promise<BaseTrade> {
  const gid = String(input.groupId ?? "");
  const { member } = await requireMember(ctx, viewer, gid);
  const orig = await ctx.kv.hget<BaseTrade>(K.trades(gid), String(input.tradeId ?? ""));
  if (!orig || orig.status !== "pending") fail("not_found", "Échange introuvable ou déjà traité.");
  assert(orig!.to === viewer.id, "forbidden", "Seule la personne qui reçoit l'échange peut faire une contre-offre.");
  const other = await getMember(ctx, gid, orig!.from);
  assert(other, "conflict", "L'autre joueur a quitté le groupe.");
  const pending = await pendingCardIds(ctx, gid);
  const giveIds = unique((Array.isArray(input.give) ? input.give : []).map(String)).slice(0, 5);
  const takeIds = unique((Array.isArray(input.take) ? input.take : []).map(String)).slice(0, 5);
  await Promise.all(giveIds.map((id) => tradableCard(ctx, gid, id, viewer.id, pending)));
  await Promise.all(takeIds.map((id) => tradableCard(ctx, gid, id, orig!.from, pending)));
  const coinsGive = Math.max(0, Math.floor(Number(input.coinsGive) || 0));
  const coinsTake = Math.max(0, Math.floor(Number(input.coinsTake) || 0));
  assert(giveIds.length + takeIds.length > 0, "invalid", "Un échange doit contenir au moins une carte.");
  assert(coinsGive <= member.coins, "invalid", "Tu n'as pas assez de jetons.");
  await saveTrade(ctx, gid, { ...orig!, status: "declined", resolvedAt: ctx.now() });
  return proposed(ctx, gid, viewer, {
    id: newId("t"),
    from: viewer.id,
    to: orig!.from,
    give: giveIds,
    take: takeIds,
    coinsGive,
    coinsTake,
    message: cleanText(input.message, 140),
    status: "pending",
    createdAt: ctx.now(),
    counterOf: orig!.id,
    listingId: orig!.listingId,
  });
}

/** Annule les propositions sans réponse depuis plus de 3 jours. Renvoie le nombre annulé. */
export async function expireTrades(ctx: SocialCtx, gid: string): Promise<number> {
  let n = 0;
  for (const t of await tradesOf(ctx, gid)) {
    if (t.status === "pending" && ctx.now() - t.createdAt > TRADE_TTL) {
      await saveTrade(ctx, gid, { ...t, status: "cancelled", resolvedAt: ctx.now() });
      n++;
    }
  }
  return n;
}

/** Historique d'échanges d'une carte (provenance), du plus récent au plus ancien. */
export async function cardHistory(ctx: SocialCtx, gid: string, cid: string) {
  const trades = (await tradesOf(ctx, gid)).filter((t) => t.status === "accepted" && (t.give.includes(cid) || t.take.includes(cid)));
  const names = await usernames(ctx, trades.flatMap((t) => [t.from, t.to]));
  return trades
    .sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0))
    .map((t) => {
      const fromGave = t.give.includes(cid);
      const giver = fromGave ? t.from : t.to;
      const receiver = fromGave ? t.to : t.from;
      return { at: t.resolvedAt ?? t.createdAt, from: names[giver] ?? "?", to: names[receiver] ?? "?" };
    });
}
