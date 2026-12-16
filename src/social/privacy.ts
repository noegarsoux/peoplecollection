/**
 * Consentement et vie privée.
 *
 * - Préférences par personne : valider chaque carte où l'on est tagué·e, refuser
 *   toute capture, sortir du classement « Star ».
 * - Cartes en attente d'accord : invisibles tant que la personne taguée n'a pas validé.
 * - Lien de revendication : la personne photographiée (même sans compte) peut
 *   supprimer sa carte, masquer sa photo, ou la revendiquer en rejoignant le groupe.
 */
import { K } from "@/lib/db";
import { rarityOf } from "@/lib/game";
import { addMember, getCard, getGroup, pushFeed, purgeCard, requireMember, usernames, withLock } from "./base";
import type { SocialCtx } from "./ctx";
import { assert, fail } from "./errors";
import { S } from "./keys";
import { type BaseGroup, type Card, type Claim, DEFAULT_PRIVACY, type PrivacySettings, type Viewer } from "./types";
import { DAY, secretToken } from "./util";

// ---------------------------------------------------------------------------
// Préférences

export async function getPrivacy(ctx: SocialCtx, uid: string): Promise<PrivacySettings> {
  return { ...DEFAULT_PRIVACY, ...((await ctx.kv.get<Partial<PrivacySettings>>(S.privacy(uid))) ?? {}) };
}

export async function getPrivacyMany(ctx: SocialCtx, uids: string[]): Promise<Record<string, PrivacySettings>> {
  const raw = uids.length ? await ctx.kv.mget<Partial<PrivacySettings>>(uids.map(S.privacy)) : [];
  return Object.fromEntries(uids.map((u, i) => [u, { ...DEFAULT_PRIVACY, ...(raw[i] ?? {}) }]));
}

export async function setPrivacy(ctx: SocialCtx, uid: string, patch: Partial<PrivacySettings>): Promise<PrivacySettings> {
  const cur = await getPrivacy(ctx, uid);
  const next: PrivacySettings = {
    consentMode: patch.consentMode === "ask" || patch.consentMode === "auto" ? patch.consentMode : cur.consentMode,
    blockCapture: typeof patch.blockCapture === "boolean" ? patch.blockCapture : cur.blockCapture,
    showInStarBoard: typeof patch.showInStarBoard === "boolean" ? patch.showInStarBoard : cur.showInStarBoard,
  };
  await ctx.kv.set(S.privacy(uid), next);
  return next;
}

// ---------------------------------------------------------------------------
// Crochets pour la route de capture de la base

/** À appeler AVANT l'analyse IA : refuse si la personne taguée bloque les captures. */
export async function assertCaptureAllowed(ctx: SocialCtx, subjectUserId: string | null | undefined, creatorId: string) {
  if (!subjectUserId || subjectUserId === creatorId) return;
  const p = await getPrivacy(ctx, subjectUserId);
  if (p.blockCapture) fail("forbidden", "Cette personne a choisi de ne pas apparaître sur des cartes. Demande-lui directement !");
}

/** À appeler APRÈS l'enregistrement de la carte : la met en attente si la personne taguée veut valider. */
export async function afterCapture(ctx: SocialCtx, card: Card): Promise<{ pending: boolean }> {
  const s = card.subjectUserId;
  if (!s || s === card.creatorId) return { pending: false };
  const p = await getPrivacy(ctx, s);
  if (p.consentMode !== "ask") return { pending: false };
  await ctx.kv.hset(S.pending(card.groupId), card.id, { subjectUserId: s, at: ctx.now() });
  return { pending: true };
}

/** Ids des cartes en attente d'accord dans un groupe. */
export async function pendingCardIds(ctx: SocialCtx, gid: string): Promise<Set<string>> {
  return new Set(Object.keys(await ctx.kv.hgetall(S.pending(gid))));
}

/**
 * Filtre à appliquer aux cartes renvoyées par la base : une carte en attente
 * n'est visible que par la personne photographiée et par celle qui l'a capturée.
 */
export async function visibleCards<T extends Pick<Card, "id" | "creatorId" | "subjectUserId">>(ctx: SocialCtx, gid: string, viewerId: string, cards: T[]): Promise<(T & { pendingConsent?: boolean })[]> {
  const pending = await pendingCardIds(ctx, gid);
  if (!pending.size) return cards;
  return cards
    .filter((c) => !pending.has(c.id) || c.creatorId === viewerId || c.subjectUserId === viewerId)
    .map((c) => (pending.has(c.id) ? { ...c, pendingConsent: true } : c));
}

export async function answerConsent(ctx: SocialCtx, viewer: Viewer, gid: string, cid: string, approve: boolean) {
  await requireMember(ctx, viewer, gid);
  const card = await getCard(ctx, gid, cid);
  assert(card.subjectUserId === viewer.id, "forbidden", "Seule la personne photographiée peut répondre.");
  const pending = await ctx.kv.hget(S.pending(gid), cid);
  if (approve) {
    assert(pending, "conflict", "Cette carte n'attend plus ton accord.");
    await ctx.kv.hdel(S.pending(gid), cid);
    await pushFeed(ctx, gid, { kind: "consentement", cardId: cid, text: `${viewer.username} a validé sa carte « ${card.title} ».` });
    return { ok: true, deleted: false };
  }
  await purgeCard(ctx, gid, card);
  return { ok: true, deleted: true };
}

// ---------------------------------------------------------------------------
// Mes apparitions : toutes les cartes où je suis, dans tous mes groupes

export async function myAppearances(ctx: SocialCtx, viewer: Viewer) {
  const gids = await ctx.kv.smembers(K.userGroups(viewer.id));
  const out: { group: { id: string; name: string }; card: Card; pending: boolean; ownerName: string }[] = [];
  for (const gid of gids) {
    const group = await getGroup(ctx, gid);
    if (!group) continue;
    const ids = await ctx.kv.zmembersRev(K.cards(gid));
    const cards = ids.length ? ((await ctx.kv.mget<Card>(ids.map(K.card))).filter(Boolean) as Card[]) : [];
    const pending = await pendingCardIds(ctx, gid);
    const mine = cards.filter((c) => c.subjectUserId === viewer.id);
    const names = await usernames(ctx, mine.map((c) => c.ownerId));
    for (const card of mine) out.push({ group: { id: gid, name: group.name }, card, pending: pending.has(card.id), ownerName: names[card.ownerId] ?? "?" });
  }
  return out.sort((a, b) => Number(b.pending) - Number(a.pending) || b.card.createdAt - a.card.createdAt);
}

// ---------------------------------------------------------------------------
// Liens de revendication

const CLAIM_TTL_S = 30 * DAY / 1000;

export async function createClaimLink(ctx: SocialCtx, viewer: Viewer, gid: string, cid: string): Promise<{ token: string; expiresAt: number }> {
  const { group } = await requireMember(ctx, viewer, gid);
  const card = await getCard(ctx, gid, cid);
  assert([card.creatorId, card.ownerId, group.ownerId].includes(viewer.id), "forbidden", "Seul·e qui a capturé ou possède la carte peut partager ce lien.");
  assert(!card.subjectUserId, "conflict", "Cette carte est déjà liée au compte de la personne photographiée.");
  const existing = await ctx.kv.get<string>(S.cardClaim(cid));
  if (existing) {
    const claim = await ctx.kv.get<Claim>(S.claim(existing));
    if (claim) return { token: existing, expiresAt: claim.createdAt + CLAIM_TTL_S * 1000 };
  }
  const token = secretToken();
  const claim: Claim = { token, groupId: gid, cardId: cid, createdBy: viewer.id, createdAt: ctx.now() };
  await ctx.kv.set(S.claim(token), claim, { px: CLAIM_TTL_S * 1000 });
  await ctx.kv.set(S.cardClaim(cid), token, { px: CLAIM_TTL_S * 1000 });
  return { token, expiresAt: claim.createdAt + CLAIM_TTL_S * 1000 };
}

async function loadClaim(ctx: SocialCtx, token: string): Promise<{ claim: Claim; card: Card; group: BaseGroup }> {
  const claim = token ? await ctx.kv.get<Claim>(S.claim(token)) : null;
  if (!claim) fail("not_found", "Ce lien n'existe pas ou a expiré. La carte a peut-être déjà été supprimée.");
  const card = await ctx.kv.get<Card>(K.card(claim!.cardId));
  const group = await getGroup(ctx, claim!.groupId);
  if (!card || !group) fail("not_found", "Cette carte n'existe plus.");
  return { claim: claim!, card: card!, group: group! };
}

/** Vue publique d'un lien : ce que la personne photographiée voit avant de décider. */
export async function viewClaim(ctx: SocialCtx, token: string) {
  const { claim, card, group } = await loadClaim(ctx, token);
  const names = await usernames(ctx, [claim.createdBy, card.ownerId]);
  return {
    groupName: group.name,
    capturedBy: names[claim.createdBy] ?? "Quelqu'un",
    ownedBy: names[card.ownerId] ?? "Quelqu'un",
    card: {
      nickname: card.nickname,
      title: card.title,
      type: card.type,
      rarity: card.rarity,
      rarityLabel: rarityOf(card.rarity).label,
      holo: card.holo,
      flavor: card.flavor,
      traits: card.traits,
      stats: card.stats,
      createdAt: card.createdAt,
      hasPhoto: Boolean(card.photo) && !card.reported,
      photoHidden: Boolean(card.reported),
    },
    claimed: Boolean(card.subjectUserId),
    // Personne croisée dans la rue : elle peut voir, masquer ou supprimer, mais le lien n'ouvre pas le groupe privé.
    stranger: card.subjectKind === "inconnu",
  };
}

export async function claimPhotoPath(ctx: SocialCtx, token: string): Promise<string> {
  const { card } = await loadClaim(ctx, token);
  if (!card.photo || card.reported) fail("not_found", "Pas de photo.");
  return card.photo!;
}

/** La personne photographiée supprime sa carte. Pas besoin de compte : le lien suffit. */
export async function claimDelete(ctx: SocialCtx, token: string) {
  const { claim, card } = await loadClaim(ctx, token);
  await withLock(ctx, `card:${card.id}`, async () => {
    await purgeCard(ctx, claim.groupId, card);
  });
  await pushFeed(ctx, claim.groupId, { kind: "suppression", text: `La personne photographiée a retiré la carte de ${card.nickname} du jeu.` });
  return { ok: true };
}

/** Masque la photo pour tout le groupe (même effet qu'un signalement : seul l'admin la voit encore). */
export async function claimHidePhoto(ctx: SocialCtx, token: string) {
  const { claim, card } = await loadClaim(ctx, token);
  await ctx.kv.set(K.card(card.id), { ...card, reported: true });
  await pushFeed(ctx, claim.groupId, { kind: "signalement", text: `La personne photographiée a masqué la photo de la carte de ${card.nickname}.` });
  return { ok: true };
}

/** Revendique la carte : rejoint le groupe si besoin et devient la personne photographiée « officielle ». */
export async function claimCard(ctx: SocialCtx, viewer: Viewer, token: string) {
  const { claim, card } = await loadClaim(ctx, token);
  assert(!card.subjectUserId, "conflict", "Cette carte a déjà été revendiquée.");
  // Le groupe est privé : une carte prise dans la rue ne sert pas d'invitation.
  assert(card.subjectKind !== "inconnu", "forbidden", "Cette carte a été prise dans la rue : tu peux la supprimer ou masquer la photo, mais elle ne donne pas accès au groupe.");
  const joined = await addMember(ctx, claim.groupId, viewer);
  await ctx.kv.set(K.card(card.id), { ...card, subjectUserId: viewer.id });
  await ctx.kv.del(S.claim(token), S.cardClaim(card.id));
  if (joined) await pushFeed(ctx, claim.groupId, { kind: "groupe", text: `${viewer.username} a rejoint le groupe grâce à sa carte.` });
  await pushFeed(ctx, claim.groupId, { kind: "revendication", cardId: card.id, text: `${viewer.username} a revendiqué sa carte « ${card.title} ». C'est officiel !` });
  return { ok: true, groupId: claim.groupId, joined };
}
