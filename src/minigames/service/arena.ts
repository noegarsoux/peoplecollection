/**
 * L'Arène côté serveur : un draft de cinq cartes parmi celles de tout le groupe, puis des combats
 * jusqu'à cinq victoires ou deux défaites. Une entrée offerte par jour, les suivantes payantes.
 */
import { ARENA, FEED, JOURNAL, fill, plural } from "../copy.ts";
import { arenaReward, draftOffers, wildTeam } from "../engine/draft.ts";
import { strongest, toFighter } from "../engine/pool.ts";
import { fail } from "../errors.ts";
import type { ArenaRun, ArenaView, GameOutcome, Ghost } from "../types.ts";
import { clamp, pick, randomId, randomOf, secretSeed, shuffle } from "../util.ts";
import type { MinigameEvent } from "../bridges.ts";
import { C, MK, TTL, charge, closeGame, emptyOutcome, isLive, journal, loadPool, nameOf, needPool, pay, redactCard, redactSide, today, withLock } from "./context.ts";
import type { Ctx, Pool } from "./context.ts";

const save = (ctx: Ctx, run: ArenaRun) => ctx.store.set(MK.arena(run.gid, run.uid), run, C.arena.runTtlS);

/**
 * Cartes proposées pour le choix en cours. On écarte celles qui ont été retirées du jeu depuis le
 * départ et celles que le joueur a déjà prises ; s'il ne reste rien, on en tire d'autres.
 */
function currentOffer(run: ArenaRun, pool: Pool): string[] {
  const round = run.picks.length;
  const picked = new Set(run.picks.map((p) => p.sourceId));
  const usable = (run.offers[round] ?? []).filter((id) => pool.byId.has(id) && !picked.has(id));
  if (usable.length) return usable;
  const free = pool.cards.filter((c) => !picked.has(c.id));
  return shuffle(free, randomOf(run.seed + round + 1))
    .slice(0, C.arena.offersPerPick)
    .map((c) => c.id);
}

export function arenaView(run: ArenaRun, pool: Pool): ArenaView {
  const last = run.fights[run.fights.length - 1] ?? null;
  return {
    runId: run.id,
    status: run.status,
    fee: run.fee,
    round: run.picks.length,
    rounds: C.arena.picks,
    offer: run.status === "draft" ? currentOffer(run, pool) : null,
    picks: run.picks.map((c) => redactCard(c, pool)),
    wins: run.wins,
    losses: run.losses,
    maxWins: C.arena.maxWins,
    maxLosses: C.arena.maxLosses,
    opponent: run.opponent ? redactSide(run.opponent, pool) : null,
    ghostOf: run.ghostOf ?? null,
    lastFight: last ? { ...last, opponent: redactSide(last.opponent, pool) } : null,
    rewards: C.arena.rewards,
    outcome: run.outcome ?? null,
  };
}

/** La partie d'Arène en cours du joueur, s'il y en a une. */
export async function arenaCurrent(ctx: Ctx, gid: string, uid: string, pool: Pool): Promise<ArenaView | null> {
  const run = await ctx.store.get<ArenaRun>(MK.arena(gid, uid));
  return run && run.status !== "fini" ? arenaView(run, pool) : null;
}

export async function arenaStart(ctx: Ctx, gid: string, uid: string): Promise<ArenaView> {
  const pool = await loadPool(ctx, gid);
  needPool(pool, "arena");
  return withLock(ctx, gid, `arena:${uid}`, async () => {
    const existing = await ctx.store.get<ArenaRun>(MK.arena(gid, uid));
    if (existing && existing.status !== "fini") return arenaView(existing, pool);
    const day = today(ctx);
    const counter = MK.day(gid, day, "arena", uid);
    const used = Number((await ctx.store.get<number>(counter)) ?? 0);
    if (used >= C.arena.maxRunsPerDay) fail(429, ARENA.full);
    const fee = used < C.arena.freeRunsPerDay ? 0 : C.arena.fee;
    if (!(await charge(ctx, gid, uid, fee))) fail(402, `Il faut ${fee} jetons pour repasser à l'Arène aujourd'hui.`);
    if (!(await ctx.store.incrCapped(counter, 1, C.arena.maxRunsPerDay, TTL.day, true))) {
      await pay(ctx, gid, uid, fee);
      fail(429, ARENA.full);
    }
    const seed = secretSeed();
    const run: ArenaRun = {
      id: randomId("a"),
      uid,
      gid,
      dayKey: day,
      fee,
      offers: draftOffers(pool.cards, seed, C.arena.picks, C.arena.offersPerPick),
      picks: [],
      status: "draft",
      wins: 0,
      losses: 0,
      opponent: null,
      ghostOf: null,
      fights: [],
      seed,
      startedAt: ctx.now(),
      paid: 0,
      outcome: null,
    };
    await save(ctx, run);
    return arenaView(run, pool);
  });
}

async function loadRun(ctx: Ctx, gid: string, uid: string, status: ArenaRun["status"][]): Promise<ArenaRun> {
  const run = await ctx.store.get<ArenaRun>(MK.arena(gid, uid));
  if (!run || !status.includes(run.status)) fail(409, "Pas de passage à l'Arène en cours.");
  return run!;
}

export async function arenaPick(ctx: Ctx, gid: string, uid: string, cardId: unknown): Promise<ArenaView> {
  const pool = await loadPool(ctx, gid);
  return withLock(ctx, gid, `arena:${uid}`, async () => {
    const run = await loadRun(ctx, gid, uid, ["draft"]);
    const id = String(cardId);
    const card = pool.byId.get(id);
    if (!card || !currentOffer(run, pool).includes(id)) fail(400, "Cette carte n'est pas proposée. Choisis parmi les trois.");
    // Une même carte peut être proposée à plusieurs joueurs : l'identifiant du choix est propre à ce passage.
    run.picks.push({ ...toFighter(card!), id: `${card!.id}~${run.picks.length}` });
    if (run.picks.length >= C.arena.picks) {
      run.status = "combats";
      await nextOpponent(ctx, run, pool);
    }
    await save(ctx, run);
    return arenaView(run, pool);
  });
}

/** Prochain adversaire : le fantôme d'un autre joueur une fois sur deux, sinon une équipe sauvage. */
async function nextOpponent(ctx: Ctx, run: ArenaRun, pool: Pool): Promise<void> {
  const rand = randomOf((run.seed ^ Math.imul(run.fights.length + 1, 0x9e3779b1)) >>> 0);
  run.ghostOf = null;
  if (rand() < C.arena.ghostChance) {
    const ghosts = (await ctx.store.lrange<Ghost>(MK.ghosts(run.gid), 0, C.arena.ghostsKept - 1))
      .map((g) => ({ ...g, team: g.team.filter((c) => isLive(c, pool)) }))
      .filter((g) => g.uid !== run.uid && g.team.length >= C.arena.lineup);
    if (ghosts.length) {
      const ghost = pick(rand, ghosts);
      run.opponent = {
        label: fill(ARENA.ghost, { name: ghost.name }),
        uid: ghost.uid,
        cards: strongest(ghost.team, C.arena.lineup).map((c, i) => ({ ...c, id: `ghost-${i}-${c.sourceId}` })),
      };
      run.ghostOf = ghost.uid;
      return;
    }
  }
  const mine = new Set(run.picks.map((p) => p.sourceId!));
  run.opponent = wildTeam(pool.cards, Math.floor(rand() * 2 ** 31) || 1, run.wins, mine);
}

export async function arenaFight(ctx: Ctx, gid: string, uid: string, lineup: unknown): Promise<ArenaView> {
  const pool = await loadPool(ctx, gid);
  return withLock(ctx, gid, `arena:${uid}`, async () => {
    const run = await loadRun(ctx, gid, uid, ["combats"]);
    const ids = Array.isArray(lineup) ? [...new Set(lineup.map(String))] : [];
    const team = ids.map((id) => run.picks.find((p) => p.id === id));
    if (ids.length !== C.arena.lineup || team.some((c) => !c) || !run.opponent) fail(400, ARENA.lineupHint);
    const seed = secretSeed();
    const won = ctx.engine(team as ArenaRun["picks"], run.opponent!.cards, seed).winner === 0;
    run.fights.push({ opponent: run.opponent!, lineup: ids, seed, won, at: ctx.now() });
    if (won) run.wins++;
    else run.losses++;
    if (run.wins >= C.arena.maxWins || run.losses >= C.arena.maxLosses) await finishArena(ctx, run);
    else await nextOpponent(ctx, run, pool);
    await save(ctx, run);
    return arenaView(run, pool);
  });
}

/** Quitter avant la fin : on repart avec la récompense des victoires déjà acquises. */
export async function arenaAbandon(ctx: Ctx, gid: string, uid: string): Promise<ArenaView> {
  const pool = await loadPool(ctx, gid);
  return withLock(ctx, gid, `arena:${uid}`, async () => {
    const run = await loadRun(ctx, gid, uid, ["draft", "combats"]);
    await finishArena(ctx, run);
    await save(ctx, run);
    return arenaView(run, pool);
  });
}

async function finishArena(ctx: Ctx, run: ArenaRun): Promise<void> {
  const { gid, uid } = run;
  run.status = "fini";
  run.opponent = null;
  run.ghostOf = null;
  const outcome: GameOutcome = emptyOutcome();
  outcome.earned = arenaReward(run.wins);
  outcome.paid = await pay(ctx, gid, uid, outcome.earned);
  outcome.line = ARENA.done[clamp(run.wins, 0, ARENA.done.length - 1)];
  const name = await nameOf(ctx, uid);
  const perfect = run.wins >= C.arena.maxWins;
  if (run.wins > 0) await ctx.store.zincrBy(MK.board(gid, "arena"), uid, run.wins);
  if (perfect) {
    await journal(ctx, gid, "arene", fill(JOURNAL.arenaPerfect, { name }));
    await ctx.store.pushFeed(gid, "minijeu", fill(FEED.arenaPerfect, { name }));
  } else if (run.wins >= 3) {
    await journal(ctx, gid, "arene", fill(JOURNAL.arena, { name, w: plural(run.wins, "victoire") }));
  }
  // Une équipe qui a tenu trois combats revient hanter les passages des autres joueurs.
  if (run.wins >= 3 && run.picks.length >= C.arena.lineup) {
    const ghost: Ghost = { uid, name, team: run.picks, wins: run.wins, at: ctx.now() };
    await ctx.store.lpushTrim(MK.ghosts(gid), ghost, C.arena.ghostsKept);
  }
  const events: MinigameEvent[] = [{ kind: "minigame.played", id: `mg:arene:${run.id}` }];
  if (perfect) events.push({ kind: "arena.perfect", id: `mg:arene:${run.id}:parfait` });
  run.outcome = await closeGame(ctx, gid, uid, outcome, events);
  run.paid = outcome.paid;
}
