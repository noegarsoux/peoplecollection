/**
 * Le Tournoi côté serveur : salle d'attente, mise en cagnotte, draft, tableau à élimination
 * directe et retransmission.
 *
 * Tout le tableau est joué au coup d'envoi avec des graines secrètes. Le serveur ne révèle chaque
 * résultat qu'à son heure : les joueurs voient un direct, et les paris d'un match restent ouverts
 * jusqu'à cinq secondes avant sa révélation.
 */
import { emitNotify } from "../bridges.ts";
import type { MinigameEvent } from "../bridges.ts";
import { FEED, JOURNAL, TOURNAMENT, fill } from "../copy.ts";
import { oddsFor, winProbability } from "../engine/bets.ts";
import { playBracket, potOf, prizeSplit, ranking } from "../engine/bracket.ts";
import { autoPick, draftOffers, houseName, houseTeam } from "../engine/draft.ts";
import { strongest, toFighter } from "../engine/pool.ts";
import { fail } from "../errors.ts";
import type { Card, Entrant, Fight, FightView, Side, Tournament, TournamentMode, TournamentView } from "../types.ts";
import { cleanText, hash32, int, randomId, randomOf, secretSeed, shuffle } from "../util.ts";
import { C, MK, TTL, charge, closeGame, emptyOutcome, journal, loadPeople, loadPool, needPool, once, pay, redactCard, today, withLock } from "./context.ts";
import type { Ctx, People, Pool } from "./context.ts";
import { fightView, saveFight, settleFight } from "./ring.ts";

const KEEP_S = Math.ceil((C.tournament.keepMs + C.tournament.lobbyTtlMs) / 1000);
/** Les paris d'un match ferment cinq secondes avant sa révélation. */
const BET_CLOSE_MS = 5000;
const PICKS = C.tournament.draft.picks;

const save = (ctx: Ctx, t: Tournament) => ctx.store.set(MK.tournament(t.gid, t.id), t, KEEP_S);

const isActive = (t: Tournament, now: number) => t.status === "attente" || t.status === "draft" || (t.status === "direct" && now < (t.endsAt ?? 0));

const fighterOf = (card: Card, entrant: Entrant) => ({ ...toFighter(card), id: `${card.id}~${entrant.id}` });

/** Cartes proposées à un joueur pour son choix de draft en cours (voir `currentOffer` de l'Arène). */
function draftOffer(entrant: Entrant, pool: Pool): string[] {
  const round = entrant.team.length;
  const picked = new Set(entrant.team.map((c) => c.sourceId));
  const usable = (entrant.offers?.[round] ?? []).filter((id) => pool.byId.has(id) && !picked.has(id));
  if (usable.length) return usable;
  const free = pool.cards.filter((c) => !picked.has(c.id));
  return shuffle(free, randomOf(hash32(`${entrant.id}:${round}`)))
    .slice(0, C.tournament.draft.offersPerPick)
    .map((c) => c.id);
}

// ---------------------------------------------------------------------------
// Vue

export async function tournamentView(ctx: Ctx, t: Tournament, uid: string, pool: Pool, people: People): Promise<TournamentView> {
  const now = ctx.now();
  const live = t.status === "direct";
  const me = t.entrants.find((e) => e.uid === uid);

  // Les combats déjà annoncés : on peut y parier, puis les revoir.
  const opened = live ? t.matches.filter((m) => now >= m.opensAt) : [];
  const stored = await ctx.store.getMany<Fight>(opened.map((m) => MK.fight(t.gid, m.fightId)));
  const fights: FightView[] = [];
  for (const f of stored) if (f) fights.push(await fightView(ctx, await settleFight(ctx, t.gid, f), uid, pool, people.names));

  return {
    id: t.id,
    name: t.name,
    size: t.size,
    fee: t.fee,
    mode: t.mode,
    hostId: t.hostId,
    hostName: people.names[t.hostId] ?? "Ancien joueur",
    status: live && now >= (t.endsAt ?? 0) ? "fini" : t.status,
    createdAt: t.createdAt,
    draftEndsAt: t.draftEndsAt ?? null,
    startedAt: t.startedAt ?? null,
    endsAt: t.endsAt ?? null,
    entrants: t.entrants.map((e) => ({
      id: e.id,
      uid: e.uid,
      name: e.name,
      bot: !e.uid,
      // Avant le coup d'envoi, chacun ne voit que sa propre équipe.
      team: live || (e.uid === uid && !!e.uid) ? e.team.map((c) => redactCard(c, pool)) : [],
      ready: live || !e.uid || t.mode !== "draft" || e.team.length >= PICKS,
    })),
    matches: t.matches.map((m) => {
      const known = now >= m.opensAt;
      const revealed = now >= m.revealAt;
      return { id: m.id, round: m.round, index: m.index, a: known ? m.a : null, b: known ? m.b : null, winner: revealed ? m.winner : null, seed: revealed ? m.seed : null, opensAt: m.opensAt, revealAt: m.revealAt, fightId: m.fightId };
    }),
    pot: live ? t.pot : t.fee * t.entrants.filter((e) => e.uid).length,
    joined: !!me,
    myDraft: t.status === "draft" && me ? { round: me.team.length, rounds: PICKS, offer: me.team.length < PICKS ? draftOffer(me, pool) : null, picks: me.team.map((c) => redactCard(c, pool)) } : null,
    prizes: t.prizes ?? null,
    fights,
  };
}

// ---------------------------------------------------------------------------
// Passages d'un état à l'autre

async function refundAll(ctx: Ctx, t: Tournament): Promise<void> {
  for (const e of t.entrants) if (e.uid && t.fee > 0 && (await once(ctx, t.gid, `t:refund:${t.id}:${e.uid}`))) await pay(ctx, t.gid, e.uid, t.fee);
  t.status = "annule";
}

/** Coup d'envoi : la maison prend les places vides, puis chacun reçoit son équipe selon le mode. */
async function begin(ctx: Ctx, t: Tournament, pool: Pool): Promise<void> {
  const now = ctx.now();
  const rand = randomOf(secretSeed());
  const seedOf = () => Math.floor(rand() * 2 ** 31) || 1;
  const taken = new Set(t.entrants.map((e) => e.name));
  while (t.entrants.length < t.size) {
    const seed = seedOf();
    const name = houseName(seed, taken);
    taken.add(name);
    t.entrants.push({ id: randomId("e"), uid: null, name, team: houseTeam(seed, int(rand, 2)), joinedAt: now });
  }
  const humans = t.entrants.filter((e) => e.uid);
  if (t.mode === "draft") {
    for (const e of humans) e.offers = draftOffers(pool.cards, seedOf(), PICKS, C.tournament.draft.offersPerPick);
    t.status = "draft";
    t.draftEndsAt = now + C.tournament.draft.seconds * 1000;
    return;
  }
  if (t.mode === "loterie") {
    const deck = shuffle(pool.cards, rand);
    let next = 0;
    for (const e of humans) e.team = Array.from({ length: Math.min(3, deck.length) }, () => fighterOf(deck[next++ % deck.length], e));
  } else {
    for (const e of humans) e.team = strongest(pool.cards.filter((c) => c.ownerId === e.uid), 3).map((c) => fighterOf(c, e));
  }
  await launch(ctx, t, pool);
}

/** Joue le tableau, fixe l'heure de chaque révélation et ouvre les paris. */
async function launch(ctx: Ctx, t: Tournament, pool: Pool): Promise<void> {
  const now = ctx.now();
  for (const e of t.entrants) {
    if (!e.uid) continue;
    if (t.mode === "draft") {
      // Temps écoulé : la maison choisit la carte la plus forte à la place des retardataires.
      while (e.team.length < PICKS) {
        const best = autoPick(draftOffer(e, pool).map((id) => pool.byId.get(id)!).filter(Boolean));
        if (!best) break;
        e.team.push(fighterOf(best, e));
      }
      delete e.offers;
    }
    // Dernier recours (plus aucune carte disponible) : la maison prête une équipe.
    if (!e.team.length) e.team = houseTeam(secretSeed(), 0);
  }
  const humans = t.entrants.filter((e) => e.uid).length;
  const withBonus = (await ctx.store.incrCapped(MK.day(t.gid, today(ctx), "tbonus", "groupe"), 1, C.tournament.bonusTournamentsPerDay, TTL.day)) > 0;
  const { pot, bonus } = potOf(t.fee, humans, withBonus);
  t.pot = pot;
  t.bonus = bonus;
  t.matches = playBracket(t.entrants, secretSeed(), now, (round, index) => ({ matchId: `${t.id}-m${round}-${index}`, fightId: `${t.id}-f${round}-${index}` }), C.tournament.pacing, ctx.engine);
  t.status = "direct";
  t.startedAt = now;
  t.endsAt = t.matches[t.matches.length - 1].revealAt;

  const rounds = TOURNAMENT.rounds[t.size] ?? [];
  for (const m of t.matches) {
    const a = t.entrants[m.a];
    const b = t.entrants[m.b];
    const sides: [Side, Side] = [
      { label: a.name, uid: a.uid, cards: a.team },
      { label: b.name, uid: b.uid, cards: b.team },
    ];
    const p = Math.round(winProbability(sides[0], sides[1], secretSeed(), C.bets.simulations, ctx.engine) * 1000) / 1000;
    const fight: Fight = {
      id: m.fightId,
      gid: t.gid,
      kind: "tournoi",
      title: `${a.name} contre ${b.name}`,
      hook: `${t.name} · ${rounds[m.round] ?? "Match"}`,
      sides,
      p,
      odds: oddsFor(p),
      opensAt: m.opensAt,
      closesAt: m.revealAt - BET_CLOSE_MS,
      revealAt: m.revealAt,
      status: "open",
      // Le résultat est déjà joué : il reste sur le serveur jusqu'à l'heure de la révélation.
      seed: m.seed,
      winner: m.winner,
      tournamentId: t.id,
      matchId: m.id,
    };
    await saveFight(ctx, fight);
  }
}

/** Fin du direct : partage de la cagnotte et annonce du vainqueur. */
async function settle(ctx: Ctx, t: Tournament): Promise<void> {
  const order = ranking(t.matches);
  const shares = prizeSplit(t.pot, t.size);
  t.prizes = [];
  for (let i = 0; i < shares.length; i++) {
    const e = t.entrants[order[i]];
    if (!e) continue;
    if (e.uid && shares[i] > 0 && (await once(ctx, t.gid, `t:prize:${t.id}:${e.uid}`))) await pay(ctx, t.gid, e.uid, shares[i]);
    t.prizes.push({ uid: e.uid, name: e.name, rank: i + 1, coins: e.uid ? shares[i] : 0 });
  }
  const winner = t.entrants[order[0]];
  if (winner?.uid) {
    const vars = { name: winner.name, t: t.name, n: shares[0] };
    await ctx.store.zincrBy(MK.board(t.gid, "tournois"), winner.uid, 1);
    await journal(ctx, t.gid, "tournoi", fill(JOURNAL.tournamentWon, vars));
    await ctx.store.pushFeed(t.gid, "minijeu", fill(FEED.tournamentWon, vars));
    await emitNotify(t.gid, [winner.uid], "minigames.win", fill(TOURNAMENT.youWon, { name: t.name, n: shares[0] }), `/tournoi/${t.id}`);
  } else {
    await journal(ctx, t.gid, "tournoi", fill(JOURNAL.tournamentBot, { t: t.name }));
  }
  for (const e of t.entrants) {
    if (!e.uid) continue;
    const events: MinigameEvent[] = [{ kind: "minigame.played", id: `mg:tournoi:${t.id}:${e.uid}` }];
    if (e === winner) events.push({ kind: "tournament.won", id: `mg:tournoi:${t.id}` });
    await closeGame(ctx, t.gid, e.uid, emptyOutcome(), events);
  }
  t.settled = true;
}

/** Fait avancer un tournoi dont une échéance est passée (salle d'attente expirée, draft fini, direct terminé). */
async function advance(ctx: Ctx, t: Tournament): Promise<Tournament> {
  const due = (now: number, x: Tournament) =>
    (x.status === "attente" && now > x.createdAt + C.tournament.lobbyTtlMs) || (x.status === "draft" && now >= (x.draftEndsAt ?? 0)) || (x.status === "direct" && !x.settled && now >= (x.endsAt ?? 0));
  if (!due(ctx.now(), t)) return t;
  return withLock(ctx, t.gid, `t:${t.id}`, async () => {
    const cur = (await ctx.store.get<Tournament>(MK.tournament(t.gid, t.id))) ?? t;
    const now = ctx.now();
    if (!due(now, cur)) return cur;
    if (cur.status === "attente") await refundAll(ctx, cur);
    else if (cur.status === "draft") await launch(ctx, cur, await loadPool(ctx, cur.gid));
    if (cur.status === "direct" && !cur.settled && now >= (cur.endsAt ?? 0)) await settle(ctx, cur);
    await save(ctx, cur);
    return cur;
  });
}

/** Modifie un tournoi sous verrou. */
async function mutate(ctx: Ctx, gid: string, tid: string, fn: (t: Tournament) => Promise<void>): Promise<Tournament> {
  return withLock(ctx, gid, `t:${tid}`, async () => {
    const t = await ctx.store.get<Tournament>(MK.tournament(gid, String(tid)));
    if (!t) fail(404, "Ce tournoi n'existe plus.");
    await fn(t!);
    await save(ctx, t!);
    return t!;
  });
}

// ---------------------------------------------------------------------------
// Actions des joueurs

export async function tournamentCreate(ctx: Ctx, gid: string, uid: string, input: { name?: unknown; size?: unknown; fee?: unknown; mode?: unknown }): Promise<TournamentView> {
  const size = Number(input.size);
  const fee = Number(input.fee);
  const mode = String(input.mode) as TournamentMode;
  if (!C.tournament.sizes.includes(size as 4 | 8)) fail(400, "Un tournoi se joue à 4 ou à 8.");
  if (!C.tournament.fees.includes(fee as 0 | 20 | 50)) fail(400, "Mise d'entrée inconnue.");
  if (!(mode in TOURNAMENT.modes)) fail(400, "Mode de tournoi inconnu.");
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  needPool(pool);
  if (mode === "equipe" && !pool.cards.some((c) => c.ownerId === uid)) fail(409, "Il te faut au moins une carte à toi pour ce mode.");

  const t = await withLock(ctx, gid, "tournaments", async () => {
    const now = ctx.now();
    const recent = await loadRecent(ctx, gid);
    const running = recent.find((x) => isActive(x, now));
    if (running) fail(409, `« ${running.name} » est déjà en cours. Un tournoi à la fois.`);
    if (!(await charge(ctx, gid, uid, fee))) fail(402, `L'inscription coûte ${fee} jetons.`);
    const name = cleanText(input.name, C.tournament.maxNameLength) || TOURNAMENT.defaultNames[int(randomOf(secretSeed()), TOURNAMENT.defaultNames.length)];
    const host = people.names[uid] ?? "Joueur";
    const created: Tournament = {
      id: randomId("t"),
      gid,
      name,
      size: size as 4 | 8,
      fee,
      mode,
      hostId: uid,
      status: "attente",
      createdAt: now,
      entrants: [{ id: randomId("e"), uid, name: host, team: [], joinedAt: now }],
      matches: [],
      pot: 0,
      bonus: 0,
    };
    await save(ctx, created);
    await ctx.store.zadd(MK.tournaments(gid), created.id, now);
    await journal(ctx, gid, "tournoi", fill(JOURNAL.tournamentOpen, { name: host, t: name }));
    if (await once(ctx, gid, "notif:tournoi", C.notify.tournamentEveryS)) {
      await emitNotify(gid, people.ids.filter((id) => id !== uid), "minigames.live", `${host} ouvre le tournoi « ${name} ». Les inscriptions sont ouvertes.`, `/tournoi/${created.id}`);
    }
    return created;
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentJoin(ctx: Ctx, gid: string, uid: string, tid: string): Promise<TournamentView> {
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  const t = await mutate(ctx, gid, tid, async (x) => {
    if (x.status !== "attente") fail(409, "Les inscriptions sont closes.");
    if (x.entrants.some((e) => e.uid === uid)) return;
    if (x.entrants.length >= x.size) fail(409, "Le tournoi est complet.");
    if (x.mode === "equipe" && !pool.cards.some((c) => c.ownerId === uid)) fail(409, "Il te faut au moins une carte à toi pour ce tournoi.");
    if (!(await charge(ctx, gid, uid, x.fee))) fail(402, `L'inscription coûte ${x.fee} jetons.`);
    x.entrants.push({ id: randomId("e"), uid, name: people.names[uid] ?? "Joueur", team: [], joinedAt: ctx.now() });
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentLeave(ctx: Ctx, gid: string, uid: string, tid: string): Promise<TournamentView> {
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  const t = await mutate(ctx, gid, tid, async (x) => {
    if (x.status !== "attente") fail(409, "Le tournoi a commencé : on ne quitte plus la table.");
    const i = x.entrants.findIndex((e) => e.uid === uid);
    if (i < 0) return;
    x.entrants.splice(i, 1);
    await pay(ctx, gid, uid, x.fee);
    if (x.hostId !== uid) return;
    // L'organisateur s'en va : le suivant prend la main, ou le tournoi s'arrête faute de joueurs.
    const heir = x.entrants.find((e) => e.uid);
    if (heir?.uid) x.hostId = heir.uid;
    else x.status = "annule";
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentCancel(ctx: Ctx, gid: string, uid: string, tid: string): Promise<TournamentView> {
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  const t = await mutate(ctx, gid, tid, async (x) => {
    if (x.hostId !== uid) fail(403, "Seul l'organisateur peut annuler le tournoi.");
    if (x.status !== "attente") fail(409, "Trop tard pour annuler : le tournoi a commencé.");
    await refundAll(ctx, x);
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentStart(ctx: Ctx, gid: string, uid: string, tid: string): Promise<TournamentView> {
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  const t = await mutate(ctx, gid, tid, async (x) => {
    if (x.hostId !== uid) fail(403, "Seul l'organisateur donne le coup d'envoi.");
    if (x.status !== "attente") return;
    needPool(pool);
    await begin(ctx, x, pool);
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentPick(ctx: Ctx, gid: string, uid: string, tid: string, cardId: unknown): Promise<TournamentView> {
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  const t = await mutate(ctx, gid, tid, async (x) => {
    if (x.status !== "draft") fail(409, "Le draft est terminé.");
    const me = x.entrants.find((e) => e.uid === uid);
    if (!me) fail(403, "Tu ne participes pas à ce tournoi.");
    if (me!.team.length >= PICKS) return;
    const id = String(cardId);
    const card = pool.byId.get(id);
    if (!card || !draftOffer(me!, pool).includes(id)) fail(400, "Cette carte n'est pas proposée. Choisis parmi les trois.");
    me!.team.push(fighterOf(card!, me!));
    // Tout le monde a fini : inutile d'attendre la fin du chrono.
    if (x.entrants.every((e) => !e.uid || e.team.length >= PICKS)) await launch(ctx, x, pool);
  });
  return tournamentView(ctx, t, uid, pool, people);
}

export async function tournamentGet(ctx: Ctx, gid: string, uid: string, tid: string): Promise<TournamentView> {
  const t = await ctx.store.get<Tournament>(MK.tournament(gid, String(tid)));
  if (!t) fail(404, "Ce tournoi n'existe plus.");
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  return tournamentView(ctx, await advance(ctx, t!), uid, pool, people);
}

async function loadRecent(ctx: Ctx, gid: string): Promise<Tournament[]> {
  const ids = (await ctx.store.ztop(MK.tournaments(gid), 4)).map((e) => e.member);
  const stored = await ctx.store.getMany<Tournament>(ids.map((id) => MK.tournament(gid, id)));
  const out: Tournament[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (stored[i]) out.push(stored[i]!);
    else await ctx.store.zrem(MK.tournaments(gid), ids[i]);
  }
  return out;
}

/** Tournois à montrer dans la salle : celui en cours, et ceux finis depuis moins de deux heures. */
export async function listTournaments(ctx: Ctx, gid: string, uid: string, pool: Pool, people: People): Promise<TournamentView[]> {
  const now = ctx.now();
  const views: TournamentView[] = [];
  for (const stored of await loadRecent(ctx, gid)) {
    const t = await advance(ctx, stored);
    const fresh = t.status === "direct" && now - (t.endsAt ?? 0) < 2 * 3600_000;
    if (isActive(t, now) || fresh) views.push(await tournamentView(ctx, t, uid, pool, people));
  }
  return views;
}

/** Un tournoi attend des joueurs ou se joue en ce moment. */
export async function tournamentLive(ctx: Ctx, gid: string): Promise<boolean> {
  const top = await ctx.store.ztop(MK.tournaments(gid), 1);
  if (!top.length) return false;
  const t = await ctx.store.get<Tournament>(MK.tournament(gid, top[0].member));
  return !!t && isActive(t, ctx.now());
}
