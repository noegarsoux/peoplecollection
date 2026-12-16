/**
 * Quitte ou double côté serveur : la série, les valeurs cachées et le chrono restent ici.
 * Le navigateur ne reçoit la valeur de la carte de droite qu'une fois son choix enregistré.
 */
import { FEED, HL, JOURNAL, fill, say } from "../copy.ts";
import { buildHlSteps, hlNextSafe, hlPot, hlSecured, judgeHl } from "../engine/hl.ts";
import { fail } from "../errors.ts";
import type { GameOutcome, HlGuess, HlRun, HlStep, HlView } from "../types.ts";
import { hash32, randomId, randomOf, secretSeed } from "../util.ts";
import { C, MK, TTL, board, closeGame, emptyOutcome, journal, loadPeople, loadPool, nameOf, needPool, once, pay, payCapped, today, withLock } from "./context.ts";
import type { Ctx } from "./context.ts";

/** Temps laissé à l'animation de correction avant que le chrono de l'étape suivante démarre. */
const REVEAL_MS = 1500;

export function hlView(run: HlRun): HlView {
  const step = run.status === "playing" ? run.steps[run.streak] : null;
  const ahead = (run.rivals ?? []).filter((r) => r.score > run.streak).sort((a, b) => a.score - b.score)[0];
  return {
    runId: run.id,
    daily: run.daily,
    status: run.status,
    streak: run.streak,
    pot: hlPot(run.streak),
    secured: hlSecured(run.streak),
    nextValue: C.hl.stepValue(run.streak + 1),
    nextSafeAt: hlNextSafe(run.streak),
    step: step ? { index: run.streak, left: step.left, right: step.right, stat: step.stat, leftValue: step.leftValue, deadline: run.shownAt + C.hl.stepMs } : null,
    reveal: run.lastReveal ?? null,
    outcome: run.outcome ?? null,
    target: ahead ? { username: ahead.username, score: ahead.score } : null,
  };
}

async function loadHl(ctx: Ctx, gid: string, uid: string, runId: string): Promise<HlRun> {
  const run = await ctx.store.get<HlRun>(MK.run(gid, String(runId)));
  if (!run || run.game !== "hl" || run.uid !== uid) fail(404, "Partie introuvable ou expirée.");
  return run!;
}

const saveHl = (ctx: Ctx, run: HlRun) => ctx.store.set(MK.run(run.gid, run.id), run, TTL.run);

export async function hlStart(ctx: Ctx, gid: string, uid: string, daily: boolean): Promise<HlView> {
  const pool = await loadPool(ctx, gid);
  needPool(pool);
  const day = today(ctx);
  const now = ctx.now();
  // Le défi du jour ne se tente qu'une fois : on le vérifie avant de toucher à quoi que ce soit.
  if (daily && !(await once(ctx, gid, `hl:daily:${day}:${uid}`, TTL.day))) fail(409, HL.dailyDone);
  // Lancer une partie clôt celle qui était en cours.
  await settleStaleHl(ctx, gid, uid, true);

  let steps: HlStep[];
  if (daily) {
    // La série du jour est figée au premier départ : tout le groupe joue exactement la même.
    const key = MK.hlDailySteps(gid, day);
    await ctx.store.setNX(key, buildHlSteps(pool.cards, hash32(`hl:${gid}:${day}`)), TTL.day);
    steps = (await ctx.store.get<HlStep[]>(key)) ?? [];
    // Une carte de la série a pu être retirée depuis : la série s'arrête avant elle.
    const cut = steps.findIndex((s) => !pool.byId.has(s.left) || !pool.byId.has(s.right));
    if (cut >= 0) steps = steps.slice(0, cut);
    if (!steps.length) steps = buildHlSteps(pool.cards, secretSeed());
  } else {
    steps = buildHlSteps(pool.cards, secretSeed());
  }

  const people = await loadPeople(ctx, gid);
  const rivals = (await board(ctx, daily ? MK.hlDaily(gid, day) : MK.board(gid, "hl"), people.names)).filter((r) => r.uid !== uid);
  const run: HlRun = { id: randomId("h"), game: "hl", uid, gid, daily, dayKey: day, steps, streak: 0, status: "playing", shownAt: now + 600, startedAt: now, paid: 0, rivals, outcome: null, lastReveal: null };
  await saveHl(ctx, run);
  await ctx.store.set(MK.hlCurrent(gid, uid), run.id, TTL.run);
  return hlView(run);
}

/** `guess` vaut "temps" quand le navigateur constate lui-même que le chrono est écoulé. */
export async function hlGuess(ctx: Ctx, gid: string, uid: string, runId: string, guess: HlGuess | "temps"): Promise<HlView> {
  if (guess !== "plus" && guess !== "moins" && guess !== "temps") fail(400, "Choix invalide.");
  return withLock(ctx, gid, `run:${runId}`, async () => {
    const run = await loadHl(ctx, gid, uid, runId);
    if (run.status !== "playing") return hlView(run);
    const now = ctx.now();
    const step = run.steps[run.streak];
    const late = guess === "temps" || now > run.shownAt + C.hl.stepMs + C.hl.graceMs;
    const correct = !late && judgeHl(step, guess as HlGuess);
    run.lastReveal = { left: step.left, right: step.right, stat: step.stat, leftValue: step.leftValue, rightValue: step.rightValue, guess: late ? "temps" : guess, correct };
    if (!correct) run.status = "lost";
    else if (++run.streak >= run.steps.length) run.status = "cleared";
    else run.shownAt = now + REVEAL_MS;
    if (run.status !== "playing") await finishHl(ctx, run);
    await saveHl(ctx, run);
    return hlView(run);
  });
}

export async function hlCash(ctx: Ctx, gid: string, uid: string, runId: string): Promise<HlView> {
  return withLock(ctx, gid, `run:${runId}`, async () => {
    const run = await loadHl(ctx, gid, uid, runId);
    if (run.status !== "playing") return hlView(run);
    if (run.streak < 1) fail(400, "Rien à encaisser pour l'instant.");
    run.status = "cashed";
    await finishHl(ctx, run);
    await saveHl(ctx, run);
    return hlView(run);
  });
}

/**
 * Une partie laissée en plan (onglet fermé, téléphone éteint) est comptée comme un temps dépassé :
 * le joueur touche quand même la part mise à l'abri. Avec `force`, même une partie encore dans
 * les temps est close (le joueur en lance une autre).
 */
export async function settleStaleHl(ctx: Ctx, gid: string, uid: string, force = false): Promise<void> {
  const runId = await ctx.store.get<string>(MK.hlCurrent(gid, uid));
  if (!runId) return;
  await withLock(ctx, gid, `run:${runId}`, async () => {
    const run = await ctx.store.get<HlRun>(MK.run(gid, String(runId)));
    if (!run || run.game !== "hl" || run.status !== "playing") {
      await ctx.store.del(MK.hlCurrent(gid, uid));
      return;
    }
    if (!force && ctx.now() <= run.shownAt + C.hl.stepMs + C.hl.graceMs) return;
    const step = run.steps[run.streak];
    run.lastReveal = { left: step.left, right: step.right, stat: step.stat, leftValue: step.leftValue, rightValue: step.rightValue, guess: "temps", correct: false };
    run.status = "lost";
    await finishHl(ctx, run);
    await saveHl(ctx, run);
  });
}

async function finishHl(ctx: Ctx, run: HlRun): Promise<void> {
  const { gid, uid } = run;
  const outcome: GameOutcome = emptyOutcome();
  const rand = randomOf(hash32(run.id));
  outcome.earned = run.status === "lost" ? hlSecured(run.streak) : hlPot(run.streak);
  const res = await payCapped(ctx, gid, uid, outcome.earned);
  outcome.paid = res.paid;
  outcome.capped = res.capped;
  const name = await nameOf(ctx, uid);

  if (run.daily) {
    // À score égal, le premier arrivé passe devant : la partie décimale diminue avec l'heure.
    const tiebreak = ((1e13 - ctx.now()) / 1e13) * 0.999;
    await ctx.store.zadd(MK.hlDaily(gid, run.dayKey), uid, run.streak + tiebreak, { ttlS: 4 * 86400 });
    const bonus = await pay(ctx, gid, uid, C.hl.dailyPlayBonus);
    if (bonus) outcome.bonus.push({ label: "Défi du jour", coins: bonus });
  }

  const key = MK.board(gid, "hl");
  const [mine, top] = await Promise.all([ctx.store.zscore(key, uid), ctx.store.ztop(key, 1)]);
  if (run.streak > 0) {
    await ctx.store.zadd(key, uid, run.streak, { best: true });
    if (!top.length || run.streak > top[0].score) outcome.record = "groupe";
    else if (mine !== null && run.streak > mine) outcome.record = "perso";
  }

  if (run.status === "cleared") outcome.line = HL.cleared;
  else if (run.status === "cashed") outcome.line = say(rand, outcome.earned >= 20 ? HL.cashBig : HL.cashSmall, { n: outcome.earned });
  else outcome.line = say(rand, run.lastReveal?.guess === "temps" ? HL.timeout : HL.wrong);

  if (outcome.record === "groupe" && run.streak >= 5) {
    await journal(ctx, gid, "hl", fill(JOURNAL.hlRecord, { name, s: run.streak }));
    await ctx.store.pushFeed(gid, "minijeu", fill(FEED.hlRecord, { name, s: run.streak }));
  } else if (run.status !== "lost" && outcome.earned >= 15) {
    await journal(ctx, gid, "hl", fill(JOURNAL.hlCash, { name, n: outcome.earned, s: run.streak }));
  } else if (run.status === "lost" && run.streak >= 8) {
    await journal(ctx, gid, "hl", fill(JOURNAL.hlLost, { name, s: run.streak }));
  }

  run.outcome = await closeGame(ctx, gid, uid, outcome, [{ kind: "minigame.played", id: `mg:hl:${run.id}` }]);
  run.paid = outcome.paid;
  await ctx.store.del(MK.hlCurrent(gid, uid));
}

/** Verse la prime du vainqueur du défi de la veille, une seule fois, au premier passage du lendemain. */
export async function settleDailyWinner(ctx: Ctx, gid: string, yesterday: string): Promise<void> {
  const top = await ctx.store.ztop(MK.hlDaily(gid, yesterday), 1);
  if (!top.length || Math.floor(top[0].score) < C.hl.dailyWinnerMinScore) return;
  if (!(await once(ctx, gid, `hl:winner:${yesterday}`))) return;
  const uid = top[0].member;
  const coins = await pay(ctx, gid, uid, C.hl.dailyWinnerBonus);
  if (!coins) return;
  const vars = { name: await nameOf(ctx, uid), s: Math.floor(top[0].score), n: coins };
  await journal(ctx, gid, "hl", fill(JOURNAL.dailyWinner, vars));
  await ctx.store.pushFeed(gid, "minijeu", fill(FEED.dailyWinner, vars));
}
