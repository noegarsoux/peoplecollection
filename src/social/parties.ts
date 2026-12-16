/**
 * Mode soirée : un événement temporaire dans un groupe.
 *
 * - Code court à afficher sur l'écran de la soirée : les invité·es rejoignent
 *   la soirée (et le groupe s'ils n'en font pas partie).
 * - Pellicule rechargée à l'arrivée.
 * - Édition limitée : les N premières cartes capturées pendant la soirée sont
 *   numérotées « 1/N … N/N » ; la première et la dernière sont en or.
 * - Défis en direct (auto-validés à partir des vraies données) + défis flash
 *   lancés par l'hôte et validés à la main.
 * - Classement live, moments forts, et remise des trophées à la fin.
 */
import { rarityIndex, rarityOf } from "@/lib/game";
import {
  FILMS_MAX,
  addMember,
  battlesOf,
  cardsBetween,
  getCard,
  getGroup,
  getMember,
  newId,
  pushFeed,
  requireMember,
  saveMember,
  tradesOf,
  usernames,
} from "./base";
import { type PartyActivity, basePoints, evaluate, flashChallenge, pickChallenges, progressOf } from "./challenges";
import type { SocialCtx } from "./ctx";
import { assert, fail } from "./errors";
import { S } from "./keys";
import { rank } from "./leaderboards";
import { getPrivacyMany, pendingCardIds } from "./privacy";
import type { Card, CardEdition, ChallengeStatus, Party, PartyAward, PartyMoment, PartyState, PartyStatus, Viewer } from "./types";
import { HOUR, cleanText, shortCode } from "./util";

export const PARTY_MAX_HOURS = 14;

export function statusOf(p: Party, now: number): PartyStatus {
  if (p.endedAt || now >= p.endsAt) return "ended";
  return now >= p.startsAt ? "live" : "scheduled";
}
const effectiveEnd = (p: Party) => p.endedAt ?? p.endsAt;

async function loadParty(ctx: SocialCtx, pid: string): Promise<Party> {
  const p = pid ? await ctx.kv.get<Party>(S.party(pid)) : null;
  if (!p) fail("not_found", "Soirée introuvable.");
  return p!;
}
const saveParty = (ctx: SocialCtx, p: Party) => ctx.kv.set(S.party(p.id), p);

// ---------------------------------------------------------------------------
// Création, liste, rejoindre

export async function createParty(
  ctx: SocialCtx,
  viewer: Viewer,
  input: { groupId?: unknown; name?: unknown; theme?: unknown; startsAt?: unknown; durationHours?: unknown; editionSize?: unknown; refillFilms?: unknown },
): Promise<Party> {
  const gid = String(input.groupId ?? "");
  await requireMember(ctx, viewer, gid);
  const name = cleanText(input.name, 40);
  assert(name.length >= 2, "invalid", "Donne un nom à la soirée.");
  const now = ctx.now();
  const startsAt = Number(input.startsAt) > 0 ? Math.max(now, Math.floor(Number(input.startsAt))) : now;
  assert(startsAt - now < 60 * 24 * HOUR, "invalid", "La soirée doit commencer dans les 60 prochains jours.");
  const hours = Math.min(PARTY_MAX_HOURS, Math.max(1, Number(input.durationHours) || 5));
  const endsAt = startsAt + hours * HOUR;
  const editionSize = Math.min(200, Math.max(5, Math.floor(Number(input.editionSize) || 25)));

  for (const other of await listParties(ctx, gid)) {
    if (other.status === "ended") continue;
    const overlaps = startsAt < effectiveEnd(other) && endsAt > other.startsAt;
    assert(!overlaps, "conflict", `« ${other.name} » est déjà prévue sur ce créneau.`);
  }

  const id = newId("p");
  let code = shortCode(5);
  while (!(await ctx.kv.set(S.partyCode(code), id, { nx: true, px: (endsAt - now + 7 * 24 * HOUR) }))) code = shortCode(5);
  const party: Party = {
    id,
    groupId: gid,
    name,
    theme: cleanText(input.theme, 80),
    hostId: viewer.id,
    code,
    startsAt,
    endsAt,
    endedAt: null,
    createdAt: now,
    editionSize,
    refillFilms: input.refillFilms !== false,
    challenges: pickChallenges(id, now),
    awards: null,
    announced: startsAt <= now,
  };
  await saveParty(ctx, party);
  await ctx.kv.zadd(S.parties(gid), startsAt, id);
  await ctx.kv.sadd(S.attendees(id), viewer.id);
  const when = startsAt <= now ? "commence maintenant" : `est prévue le ${new Date(startsAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`;
  await pushFeed(ctx, gid, { kind: "soiree", text: `🎉 ${viewer.username} lance la soirée « ${name} » : elle ${when}. Édition limitée à ${editionSize} cartes !` });
  if (startsAt <= now) await grantArrival(ctx, party, viewer.id);
  return party;
}

export async function listParties(ctx: SocialCtx, gid: string) {
  const ids = (await ctx.kv.zrevrange(S.parties(gid), 0, 29)).map((x) => x.member);
  const parties = ids.length ? ((await ctx.kv.mget<Party>(ids.map(S.party))).filter(Boolean) as Party[]) : [];
  const now = ctx.now();
  const counts = await Promise.all(parties.map((p) => ctx.kv.scard(S.attendees(p.id))));
  return parties.map((p, i) => ({ ...p, status: statusOf(p, now), attendeeCount: counts[i] }));
}

/** Recharge la pellicule à l'arrivée (une fois par soirée, seulement quand elle est en cours). */
async function grantArrival(ctx: SocialCtx, party: Party, uid: string) {
  if (!party.refillFilms || statusOf(party, ctx.now()) !== "live") return false;
  if (await ctx.kv.sismember(S.partyFilms(party.id), uid)) return false;
  const m = await getMember(ctx, party.groupId, uid);
  if (!m) return false;
  await ctx.kv.sadd(S.partyFilms(party.id), uid);
  if (m.films < FILMS_MAX) await saveMember(ctx, party.groupId, { ...m, films: FILMS_MAX, filmsAt: ctx.now() });
  return true;
}

/** Rejoindre par id (membre du groupe) ou par code (ajoute au groupe si besoin). */
export async function joinParty(ctx: SocialCtx, viewer: Viewer, input: { partyId?: unknown; code?: unknown }) {
  let pid = String(input.partyId ?? "");
  if (!pid && input.code) pid = (await ctx.kv.get<string>(S.partyCode(String(input.code).trim()))) ?? "";
  if (!pid) fail("not_found", "Code de soirée inconnu.");
  const party = await loadParty(ctx, pid);
  assert(statusOf(party, ctx.now()) !== "ended", "conflict", "Cette soirée est terminée.");
  let joinedGroup = false;
  if (!(await getMember(ctx, party.groupId, viewer.id))) {
    assert(input.code, "forbidden", "Il faut le code de la soirée pour la rejoindre.");
    joinedGroup = await addMember(ctx, party.groupId, viewer);
    if (joinedGroup) await pushFeed(ctx, party.groupId, { kind: "groupe", text: `${viewer.username} a rejoint le groupe pendant « ${party.name} ».` });
  }
  const isNew = !(await ctx.kv.sismember(S.attendees(pid), viewer.id));
  await ctx.kv.sadd(S.attendees(pid), viewer.id);
  const refilled = await grantArrival(ctx, party, viewer.id);
  return { partyId: pid, groupId: party.groupId, joinedGroup, isNew, refilled };
}

export async function leaveParty(ctx: SocialCtx, viewer: Viewer, pid: string) {
  const party = await loadParty(ctx, pid);
  assert(party.hostId !== viewer.id, "invalid", "Tu organises cette soirée : termine-la plutôt.");
  await ctx.kv.srem(S.attendees(pid), viewer.id);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Hôte

async function requireHost(ctx: SocialCtx, viewer: Viewer, pid: string) {
  const party = await loadParty(ctx, pid);
  const group = await getGroup(ctx, party.groupId);
  assert(party.hostId === viewer.id || group?.ownerId === viewer.id, "forbidden", "Réservé à l'hôte de la soirée.");
  return party;
}

export async function endParty(ctx: SocialCtx, viewer: Viewer, pid: string) {
  const party = await requireHost(ctx, viewer, pid);
  assert(statusOf(party, ctx.now()) !== "ended", "conflict", "La soirée est déjà terminée.");
  party.endedAt = Math.max(party.startsAt, ctx.now());
  await saveParty(ctx, party);
  return finalize(ctx, party);
}

export async function extendParty(ctx: SocialCtx, viewer: Viewer, pid: string, hours: number) {
  const party = await requireHost(ctx, viewer, pid);
  assert(statusOf(party, ctx.now()) !== "ended", "conflict", "La soirée est déjà terminée.");
  const h = Math.min(4, Math.max(0.5, Number(hours) || 1));
  party.endsAt = Math.min(party.startsAt + PARTY_MAX_HOURS * HOUR, party.endsAt + h * HOUR);
  await saveParty(ctx, party);
  return party;
}

export async function addFlashChallenge(ctx: SocialCtx, viewer: Viewer, pid: string, input: { title?: unknown; description?: unknown; points?: unknown; durationMin?: unknown }) {
  const party = await requireHost(ctx, viewer, pid);
  assert(statusOf(party, ctx.now()) === "live", "conflict", "Les défis flash se lancent pendant la soirée.");
  const title = cleanText(input.title, 50);
  assert(title.length >= 3, "invalid", "Donne un titre au défi.");
  const active = party.challenges.filter((c) => c.kind === "flash" && (c.endsAt ?? 0) > ctx.now());
  assert(active.length < 3, "invalid", "3 défis flash maximum en même temps.");
  const ch = flashChallenge(
    {
      title,
      description: cleanText(input.description, 140) || "Capture la preuve et envoie-la à l'hôte !",
      points: Math.min(100, Math.max(5, Math.floor(Number(input.points) || 25))),
      durationMin: Math.min(120, Math.max(5, Math.floor(Number(input.durationMin) || 15))),
    },
    ctx.now(),
    newId("fl"),
  );
  party.challenges.push(ch);
  await saveParty(ctx, party);
  return ch;
}

/** Un·e invité·e propose une carte capturée pendant la soirée comme preuve d'un défi flash. */
export async function submitFlash(ctx: SocialCtx, viewer: Viewer, pid: string, challengeId: string, cardId: string) {
  const party = await loadParty(ctx, pid);
  assert(await ctx.kv.sismember(S.attendees(pid), viewer.id), "forbidden", "Rejoins d'abord la soirée.");
  const ch = party.challenges.find((c) => c.id === challengeId && c.kind === "flash");
  if (!ch) fail("not_found", "Défi introuvable.");
  assert((ch!.endsAt ?? 0) > ctx.now(), "conflict", "Trop tard, ce défi est terminé !");
  const card = await getCard(ctx, party.groupId, cardId);
  assert(card.creatorId === viewer.id, "forbidden", "La preuve doit être une carte que tu as capturée.");
  assert(card.createdAt >= ch!.createdAt, "invalid", "La carte doit avoir été capturée après le lancement du défi.");
  ch!.submissions = [...(ch!.submissions ?? []).filter((s) => s.userId !== viewer.id), { userId: viewer.id, cardId, at: ctx.now() }];
  await saveParty(ctx, party);
  return { ok: true };
}

export async function judgeFlash(ctx: SocialCtx, viewer: Viewer, pid: string, challengeId: string, userId: string, approve: boolean) {
  const party = await requireHost(ctx, viewer, pid);
  const ch = party.challenges.find((c) => c.id === challengeId && c.kind === "flash");
  if (!ch) fail("not_found", "Défi introuvable.");
  const sub = ch!.submissions?.find((s) => s.userId === userId);
  if (!sub) fail("not_found", "Pas de proposition de cette personne.");
  if (approve) {
    ch!.approved = [...new Set([...(ch!.approved ?? []), userId])];
  } else {
    ch!.submissions = ch!.submissions!.filter((s) => s.userId !== userId);
    ch!.approved = (ch!.approved ?? []).filter((u) => u !== userId);
  }
  await saveParty(ctx, party);
  if (approve && ch!.approved!.length === 1) {
    const names = await usernames(ctx, [userId]);
    await pushFeed(ctx, party.groupId, { kind: "defi", cardId: sub!.cardId, text: `⚡ ${names[userId] ?? "Quelqu'un"} remporte le défi flash « ${ch!.title} » !` });
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Éditions limitées

/** Numérote les cartes éligibles pas encore numérotées. Sans verrou : on saute ce tour. */
async function mintEditions(ctx: SocialCtx, party: Party, eligible: Card[], editions: Record<string, CardEdition>) {
  const mine = Object.entries(editions).filter(([, e]) => e.partyId === party.id);
  let minted = mine.length;
  const todo = eligible.filter((c) => !editions[c.id]);
  if (!todo.length || minted >= party.editionSize) return minted;
  const lockKey = S.lock(`mint:${party.id}`);
  if (!(await ctx.kv.set(lockKey, 1, { nx: true, px: 5000 }))) return minted;
  try {
    const fresh = await ctx.kv.hgetall<CardEdition>(S.editions(party.groupId));
    minted = Object.values(fresh).filter((e) => e.partyId === party.id).length;
    for (const c of todo) {
      if (minted >= party.editionSize) break;
      if (fresh[c.id]) continue;
      minted++;
      const ed: CardEdition = { partyId: party.id, partyName: party.name, number: minted, total: party.editionSize, gold: minted === 1 || minted === party.editionSize };
      await ctx.kv.hset(S.editions(party.groupId), c.id, ed);
      editions[c.id] = ed;
    }
  } finally {
    await ctx.kv.del(lockKey);
  }
  return minted;
}

export async function editionsOf(ctx: SocialCtx, gid: string) {
  return ctx.kv.hgetall<CardEdition>(S.editions(gid));
}

// ---------------------------------------------------------------------------
// État live

async function activity(ctx: SocialCtx, party: Party, attendees: Set<string>): Promise<PartyActivity> {
  const end = Math.min(effectiveEnd(party), ctx.now());
  const [cards, trades, battles, pending] = await Promise.all([
    cardsBetween(ctx, party.groupId, party.startsAt, end),
    tradesOf(ctx, party.groupId),
    battlesOf(ctx, party.groupId),
    pendingCardIds(ctx, party.groupId),
  ]);
  const inWindow = (t: number) => t >= party.startsAt && t <= end;
  return {
    cards: cards.filter((c) => attendees.has(c.creatorId) && !pending.has(c.id)).sort((a, b) => a.createdAt - b.createdAt),
    trades: trades.filter((t) => t.status === "accepted" && inWindow(t.resolvedAt ?? 0) && (attendees.has(t.from) || attendees.has(t.to))),
    battles: battles.filter((b) => inWindow(b.at)),
  };
}

type Computed = {
  attendees: string[];
  act: PartyActivity;
  points: Map<string, number>;
  challenges: (Omit<ChallengeStatus, "progress" | "done" | "winners"> & { results: Map<string, { progress: number; doneAt: number | null }>; winners: { userId: string; at: number }[] })[];
  editions: Record<string, CardEdition>;
  minted: number;
};

async function compute(ctx: SocialCtx, party: Party): Promise<Computed> {
  const attendees = await ctx.kv.smembers(S.attendees(party.id));
  const set = new Set(attendees);
  const act = await activity(ctx, party, set);
  const editions = await editionsOf(ctx, party.groupId);
  const minted = await mintEditions(ctx, party, act.cards, editions);

  const points = new Map<string, number>(attendees.map((u) => [u, 0]));
  for (const u of attendees) {
    const p = progressOf(u, act);
    const golds = act.cards.filter((c) => c.creatorId === u && editions[c.id]?.partyId === party.id && editions[c.id].gold).length;
    points.set(u, basePoints(p, act.cards.filter((c) => c.creatorId === u)) + golds * 10);
  }
  const challenges = party.challenges.map((ch) => {
    const results = new Map(attendees.map((u) => [u, evaluate(ch, u, act)]));
    const winners = [...results.entries()]
      .filter(([, r]) => r.doneAt !== null)
      .map(([userId, r]) => ({ userId, at: r.doneAt! }))
      .sort((a, b) => a.at - b.at);
    if (ch.kind === "flash" && ch.approved) winners.sort((a, b) => ch.approved!.indexOf(a.userId) - ch.approved!.indexOf(b.userId));
    winners.forEach((w, i) => points.set(w.userId, (points.get(w.userId) ?? 0) + ch.points + (i === 0 ? ch.firstBonus : 0)));
    return { ...ch, results, winners };
  });
  return { attendees, act, points, challenges, editions, minted };
}

function moments(party: Party, c: Computed, names: Record<string, string>): PartyMoment[] {
  const out: PartyMoment[] = [];
  for (const card of c.act.cards) {
    const who = names[card.creatorId] ?? "?";
    const ed = c.editions[card.id];
    if (ed?.partyId === party.id && ed.gold) out.push({ at: card.createdAt, emoji: "🥇", text: `${who} frappe l'édition or ${ed.number}/${ed.total} : ${card.nickname} !` });
    if (rarityIndex(card.rarity) >= 4) out.push({ at: card.createdAt, emoji: "🌟", text: `${who} capture ${card.nickname}, carte ${rarityOf(card.rarity).label} !` });
    else if (card.holo) out.push({ at: card.createdAt, emoji: "✨", text: `${who} décroche une holo : ${card.nickname}.` });
  }
  for (const ch of c.challenges) {
    const first = ch.winners[0];
    if (first) out.push({ at: first.at, emoji: ch.kind === "flash" ? "⚡" : "🏁", text: `${names[first.userId] ?? "?"} remporte « ${ch.title} » en premier (+${ch.points + ch.firstBonus}).` });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, 20);
}

export async function partyState(ctx: SocialCtx, viewer: Viewer, pid: string): Promise<PartyState> {
  let party = await loadParty(ctx, pid);
  const { group } = await requireMember(ctx, viewer, party.groupId);
  const now = ctx.now();
  let status = statusOf(party, now);

  if (status === "live" && !party.announced) {
    party = { ...party, announced: true };
    await saveParty(ctx, party);
    await pushFeed(ctx, party.groupId, { kind: "soiree", text: `🎉 La soirée « ${party.name} » commence ! Code : ${party.code}` });
  }
  if (status === "ended" && !party.awards) {
    await finalize(ctx, party);
    party = await loadParty(ctx, pid);
    status = "ended";
  }
  const attending = await ctx.kv.sismember(S.attendees(pid), viewer.id);
  if (attending && status === "live") await grantArrival(ctx, party, viewer.id);

  const c = await compute(ctx, party);
  const owners = c.act.cards.map((x) => x.ownerId);
  const names = await usernames(ctx, [...c.attendees, ...owners]);
  const scoreboard = rank([...c.points.entries()].map(([userId, score]) => ({ userId, score })), names);

  const challenges: ChallengeStatus[] = c.challenges
    .filter((ch) => ch.kind !== "flash" || (ch.endsAt ?? 0) > now || ch.winners.length > 0 || status === "ended")
    .map(({ results, winners, ...ch }) => {
      const r = results.get(viewer.id) ?? { progress: 0, doneAt: null };
      const isHostView = party.hostId === viewer.id || group.ownerId === viewer.id;
      return {
        ...ch,
        submissions: isHostView ? ch.submissions : ch.submissions?.filter((s) => s.userId === viewer.id),
        progress: r.progress,
        done: r.doneAt !== null,
        winners: winners.map((w) => ({ ...w, username: names[w.userId] ?? "?" })),
      };
    });

  const drops = c.act.cards
    .filter((card) => c.editions[card.id]?.partyId === party.id)
    .reverse()
    .slice(0, 12)
    .map((card) => ({
      cardId: card.id,
      nickname: card.nickname,
      title: card.title,
      rarity: card.rarity,
      holo: card.holo,
      ownerName: names[card.ownerId] ?? "?",
      edition: c.editions[card.id],
      photo: card.photo && !card.reported ? `/api/photo/${card.id}?g=${party.groupId}` : null,
    }));

  const isHost = party.hostId === viewer.id || group.ownerId === viewer.id;
  const publicChallenges = isHost
    ? party.challenges
    : party.challenges.map((ch) => (ch.submissions ? { ...ch, submissions: ch.submissions.filter((s) => s.userId === viewer.id) } : ch));
  return {
    party: { ...party, challenges: publicChallenges, status },
    group: { id: group.id, name: group.name },
    isHost,
    attending,
    attendees: c.attendees.map((u) => ({ userId: u, username: names[u] ?? "?" })),
    minted: c.minted,
    scoreboard,
    challenges,
    me: attending ? { points: c.points.get(viewer.id) ?? 0, progress: progressOf(viewer.id, c.act) } : null,
    moments: moments(party, c, names),
    drops,
    now,
  };
}

// ---------------------------------------------------------------------------
// Fin de soirée : trophées, points au classement du groupe, annonce dans le fil

export function computeAwards(c: Computed, names: Record<string, string>, starAllowed: Record<string, boolean>): PartyAward[] {
  const awards: PartyAward[] = [];
  const top = (score: (u: string) => number, filter: (u: string) => boolean = () => true) => {
    let best: { u: string; v: number } | null = null;
    for (const u of c.attendees) {
      if (!filter(u)) continue;
      const v = score(u);
      if (v > 0 && (!best || v > best.v)) best = { u, v };
    }
    return best;
  };
  const prog = new Map(c.attendees.map((u) => [u, progressOf(u, c.act)]));
  const push = (key: PartyAward["key"], title: string, emoji: string, unit: string, best: { u: string; v: number } | null) => {
    if (best) awards.push({ key, title, emoji, unit, userId: best.u, username: names[best.u] ?? "?", value: best.v });
  };
  push("mvp", "MVP de la soirée", "🏆", "pts", top((u) => c.points.get(u) ?? 0));
  push("paparazzi", "Paparazzi", "📸", "captures", top((u) => prog.get(u)!.captures));
  push("star", "Star de la soirée", "🌟", "photos", top((u) => prog.get(u)!.gotCaptured, (u) => starAllowed[u] !== false));
  push("trader", "Roi·reine du troc", "🤝", "échanges", top((u) => prog.get(u)!.trades));
  push("gladiateur", "Gladiateur·rice", "⚔️", "victoires", top((u) => prog.get(u)!.battleWins));
  const luck = top((u) => {
    const b = prog.get(u)!.bestRarity;
    return b ? rarityIndex(b) : 0;
  });
  if (luck) push("chanceux", "Main en or", "🍀", rarityOf(prog.get(luck.u)!.bestRarity!).label, { u: luck.u, v: luck.v });
  return awards;
}

async function finalize(ctx: SocialCtx, party: Party) {
  const lockKey = S.lock(`finalize:${party.id}`);
  if (!(await ctx.kv.set(lockKey, 1, { nx: true, px: 15000 }))) return party;
  try {
    const fresh = await loadParty(ctx, party.id);
    if (fresh.awards) return fresh;
    const c = await compute(ctx, fresh);
    const names = await usernames(ctx, c.attendees);
    const privacy = await getPrivacyMany(ctx, c.attendees);
    const awards = computeAwards(c, names, Object.fromEntries(c.attendees.map((u) => [u, privacy[u].showInStarBoard])));
    for (const [u, pts] of c.points) if (pts > 0) await ctx.kv.zincrby(S.partyPoints(fresh.groupId), pts, u);
    const done: Party = { ...fresh, endedAt: fresh.endedAt ?? fresh.endsAt, awards };
    await saveParty(ctx, done);
    const podium = awards.length ? awards.slice(0, 3).map((a) => `${a.emoji} ${a.title} : ${a.username}`).join(" · ") : "Personne n'a joué, la prochaine sera la bonne !";
    await pushFeed(ctx, fresh.groupId, { kind: "soiree", text: `🌙 Fin de « ${fresh.name} » : ${c.act.cards.length} cartes capturées, ${c.minted} éditions limitées. ${podium}` });
    return done;
  } finally {
    await ctx.kv.del(lockKey);
  }
}
