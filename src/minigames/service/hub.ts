/**
 * La salle : tout ce que l'accueil affiche (jeux ouverts, compteurs du jour, classements, journal),
 * la version légère pour les écrans en direct, et les préférences du joueur.
 */
import { HUB } from "../copy.ts";
import { toPublicCard } from "../engine/pool.ts";
import { fail } from "../errors.ts";
import { gameWeekKey, previousDayKey } from "../time.ts";
import type { BadgeState, Boards, FightView, HubState, PublicCard, TournamentView } from "../types.ts";
import { arenaCurrent } from "./arena.ts";
import { C, MK, board, cached, dayCount, loadPeople, loadPool, readJournal, today } from "./context.ts";
import type { Ctx } from "./context.ts";
import type { DuelRecord } from "./duel.ts";
import { settleDailyWinner, settleStaleHl } from "./hl.ts";
import { expressOpen, ringFights } from "./ring.ts";
import { listTournaments, tournamentLive } from "./tournament.ts";

export async function hubState(ctx: Ctx, gid: string, uid: string): Promise<HubState> {
  await settleStaleHl(ctx, gid, uid);
  const day = today(ctx);
  const yesterday = previousDayKey(day);
  await settleDailyWinner(ctx, gid, yesterday);

  const [pool, people, me] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid), ctx.store.member(gid, uid)]);
  if (!me) fail(403, "Tu ne fais pas partie de ce groupe.");
  const s = ctx.store;
  const [arcade, stakes, arenaRuns, duels, stampsToday, dailyPlayed, myDaily, stamps, completed, optOut, myHl] = await Promise.all([
    dayCount(ctx, gid, "arcade", uid),
    dayCount(ctx, gid, "stakes", uid),
    dayCount(ctx, gid, "arena", uid),
    dayCount(ctx, gid, "duels", uid),
    dayCount(ctx, gid, "stamps", uid),
    s.get<number>(MK.once(gid, `hl:daily:${day}:${uid}`)),
    s.zscore(MK.hlDaily(gid, day), uid),
    s.hget<number>(MK.loyalty(gid), uid),
    s.hget<number>(MK.loyaltyDone(gid), uid),
    s.hget<number>(MK.optOut(gid), uid),
    s.zscore(MK.board(gid, "hl"), uid),
  ]);
  const [dailyBoard, yesterdayBoard, hlTop, potesTop, robotTop] = await Promise.all([
    board(ctx, MK.hlDaily(gid, day), people.names),
    board(ctx, MK.hlDaily(gid, yesterday), people.names, 1),
    board(ctx, MK.board(gid, "hl"), people.names, 1),
    board(ctx, MK.board(gid, "potes"), people.names, 1),
    board(ctx, MK.board(gid, "robot"), people.names, 1),
  ]);
  const fights = await ringFights(ctx, gid, uid, pool, people);
  const [arena, tournaments, journal] = await Promise.all([arenaCurrent(ctx, gid, uid, pool), listTournaments(ctx, gid, uid, pool, people), readJournal(ctx, gid, pool)]);
  // Sert au badge du bouton d'accès : inutile d'annoncer une partie gratuite dans une salle fermée.
  await s.set(MK.open(gid), pool.enough ? 1 : 0, pool.enough ? 86400 : 600);

  return {
    now: ctx.now(),
    me: { id: uid, username: people.names[uid] ?? "Joueur", coins: me!.coins },
    members: people.list,
    pool: { cards: pool.cards.length, people: pool.people, enough: pool.enough, arena: pool.arena },
    day: {
      key: day,
      arcadeEarned: arcade,
      arcadeCap: C.arcadeDailyCap,
      stakes,
      stakeCap: C.bets.dailyStakeCap,
      arenaRuns,
      arenaFree: arenaRuns < C.arena.freeRunsPerDay,
      arenaMax: C.arena.maxRunsPerDay,
      duelsRewarded: duels,
      duelsRewardable: C.duel.rewardedPerDay,
    },
    daily: {
      played: !!dailyPlayed,
      myScore: myDaily === null ? null : Math.floor(myDaily),
      board: dailyBoard,
      yesterday: yesterdayBoard[0] && yesterdayBoard[0].score >= C.hl.dailyWinnerMinScore ? yesterdayBoard[0] : null,
    },
    loyalty: { stamps: Number(stamps ?? 0), target: C.loyalty.stamps, today: stampsToday, perDay: C.loyalty.stampsPerDay, completed: Number(completed ?? 0), coins: C.loyalty.coins },
    records: { hl: hlTop[0] ?? null, myHl: Math.floor(myHl ?? 0), potes: potesTop[0] ?? null, robot: robotTop[0] ?? null },
    fights,
    arena,
    tournaments,
    journal,
    prefs: { optOut: !!optOut },
  };
}

export type LiveState = { now: number; coins: number; fights: FightView[]; tournaments: TournamentView[] };

/** Version légère pour les écrans en direct : les combats, les tournois et le solde, rien d'autre. */
export async function liveState(ctx: Ctx, gid: string, uid: string): Promise<LiveState> {
  const [pool, people, me] = await Promise.all([cached(ctx, `pool:${gid}`, () => loadPool(ctx, gid)), cached(ctx, `people:${gid}`, () => loadPeople(ctx, gid)), ctx.store.member(gid, uid)]);
  const fights = await ringFights(ctx, gid, uid, pool, people);
  const tournaments = await listTournaments(ctx, gid, uid, pool, people);
  return { now: ctx.now(), coins: me?.coins ?? 0, fights, tournaments };
}

/** De quoi allumer le bouton d'accès depuis l'écran principal du jeu. */
export async function badge(ctx: Ctx, gid: string, uid: string): Promise<BadgeState> {
  const day = today(ctx);
  const s = ctx.store;
  const [open, dailyPlayed, arenaRuns, express, tournament] = await Promise.all([
    s.get<number>(MK.open(gid)),
    s.get<number>(MK.once(gid, `hl:daily:${day}:${uid}`)),
    dayCount(ctx, gid, "arena", uid),
    expressOpen(ctx, gid),
    tournamentLive(ctx, gid),
  ]);
  let enough = open;
  if (enough === null) {
    enough = (await loadPool(ctx, gid)).enough ? 1 : 0;
    await s.set(MK.open(gid), enough, enough ? 86400 : 600);
  }
  if (!enough) return { free: 0, live: false };
  return { free: (dailyPlayed ? 0 : 1) + (arenaRuns < C.arena.freeRunsPerDay ? 1 : 0), live: express || tournament };
}

/** Les cartes admises dans les mini-jeux, telles que le navigateur peut les afficher. */
export async function poolView(ctx: Ctx, gid: string): Promise<{ cards: PublicCard[] }> {
  const pool = await loadPool(ctx, gid);
  return { cards: pool.cards.map((c) => toPublicCard(c, gid)) };
}

export async function boards(ctx: Ctx, gid: string): Promise<Boards> {
  const people = await loadPeople(ctx, gid);
  const top = (game: string) => board(ctx, MK.board(gid, game), people.names);
  const [hl, potes, robot, arena, tournois, paris, duelsRaw] = await Promise.all([
    top("hl"),
    top("potes"),
    top("robot"),
    top("arena"),
    top("tournois"),
    top(`paris:${gameWeekKey(ctx.now())}`),
    ctx.store.hgetall<DuelRecord>(MK.duels(gid)),
  ]);
  const duels = Object.values(duelsRaw)
    .filter((d) => people.names[d.a] && people.names[d.b])
    .map((d) => ({ ...d, aName: people.names[d.a], bName: people.names[d.b] }))
    .sort((x, y) => y.aWins + y.bWins + y.draws - (x.aWins + x.bWins + x.draws))
    .slice(0, 12);
  return { hl, potes, robot, arena, tournois, paris, duels };
}

/** Un joueur peut retirer des mini-jeux toutes les cartes où il apparaît. */
export async function setPrefs(ctx: Ctx, gid: string, uid: string, input: { optOut?: unknown }): Promise<{ optOut: boolean; message: string }> {
  const optOut = input.optOut === true;
  if (optOut) await ctx.store.hset(MK.optOut(gid), uid, 1);
  else await ctx.store.hdel(MK.optOut(gid), uid);
  await ctx.store.del(MK.open(gid));
  return { optOut, message: optOut ? HUB.optOutOn : HUB.optOutOff };
}
