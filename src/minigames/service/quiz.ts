/**
 * Quiz côté serveur : les questions et leurs réponses restent ici. Le navigateur reçoit une
 * question à la fois, sans la réponse, et la correction seulement après avoir répondu.
 */
import { GAMES, JOURNAL, fill, quizVerdict } from "../copy.ts";
import { buildPotesQuiz, buildRobotQuiz, potesPoints, quizCoins, robotPoints } from "../engine/quiz.ts";
import { fail } from "../errors.ts";
import type { GameOutcome, QuizCluePublic, QuizMode, QuizQuestion, QuizRun, QuizView } from "../types.ts";
import { randomId, secretSeed } from "../util.ts";
import { C, MK, TTL, closeGame, emptyOutcome, journal, loadPeople, loadPool, nameOf, needPool, payCapped, today, withLock } from "./context.ts";
import type { Ctx } from "./context.ts";
import type { MinigameEvent } from "../bridges.ts";

/** Pause laissée à la correction avant le chrono de la question suivante. */
const REVEAL_MS = 1800;

const cfgOf = (mode: QuizMode) => (mode === "potes" ? C.quiz.potes : C.quiz.robot);

/** Adresse de la photo d'un suspect : elle ne contient pas l'identifiant de la carte. */
const photoUrl = (run: QuizRun, index: number) => `/api/minigames/photo?g=${encodeURIComponent(run.gid)}&run=${run.id}&q=${index}`;

function publicClues(run: QuizRun, q: QuizQuestion, index: number, shown: number): QuizCluePublic[] {
  return (q.clues ?? []).slice(0, shown).map((c) => (c.kind === "photo" ? { kind: c.kind, blur: c.blur, photo: photoUrl(run, index) } : { kind: c.kind, text: c.text }));
}

export function quizView(run: QuizRun, now: number): QuizView {
  const q = run.status === "playing" ? run.questions[run.index] : null;
  const cfg = cfgOf(run.mode);
  return {
    runId: run.id,
    mode: run.mode,
    status: run.status,
    index: run.index,
    total: run.questions.length,
    score: run.score,
    correct: run.correct,
    question: q
      ? {
          kind: q.kind,
          prompt: q.prompt,
          quote: q.quote,
          cardIds: q.cardIds,
          options: q.options.map((o) => ({ id: o.id, label: o.label })),
          deadline: run.shownAt + cfg.questionMs,
          clues: run.mode === "robot" ? publicClues(run, q, run.index, run.cluesShown) : undefined,
          cluesTotal: run.mode === "robot" ? (q.clues ?? []).length : undefined,
          worth: run.mode === "robot" ? robotPoints(run.cluesShown) : potesPoints(Math.max(0, now - run.shownAt)),
        }
      : null,
    reveal: run.lastReveal ?? null,
    outcome: run.outcome ?? null,
  };
}

async function loadQuiz(ctx: Ctx, gid: string, uid: string, runId: string): Promise<QuizRun> {
  const run = await ctx.store.get<QuizRun>(MK.run(gid, String(runId)));
  if (!run || run.game !== "quiz" || run.uid !== uid) fail(404, "Partie introuvable ou expirée.");
  return run!;
}

const saveQuiz = (ctx: Ctx, run: QuizRun) => ctx.store.set(MK.run(run.gid, run.id), run, TTL.run);

export async function quizStart(ctx: Ctx, gid: string, uid: string, mode: QuizMode): Promise<QuizView> {
  if (mode !== "potes" && mode !== "robot") fail(400, "Quiz inconnu.");
  const pool = await loadPool(ctx, gid);
  needPool(pool, "quiz");
  const seed = secretSeed();
  const questions = mode === "potes" ? buildPotesQuiz(pool.cards, (await loadPeople(ctx, gid)).list, seed, C.quiz.potes.questions, ctx.engine) : buildRobotQuiz(pool.cards, seed);
  if (questions.length < 3) fail(409, "Les cartes du groupe ne donnent pas encore assez de matière pour ce quiz. Encore quelques photos et ça ouvre.");
  const now = ctx.now();
  const run: QuizRun = { id: randomId("q"), game: "quiz", mode, uid, gid, dayKey: today(ctx), questions, index: 0, cluesShown: 1, score: 0, correct: 0, status: "playing", shownAt: now + 800, startedAt: now, paid: 0, outcome: null, lastReveal: null };
  await saveQuiz(ctx, run);
  return quizView(run, now);
}

/** Portrait-robot : demande l'indice suivant (et fait baisser les points en jeu). */
export async function quizClue(ctx: Ctx, gid: string, uid: string, runId: string): Promise<QuizView> {
  return withLock(ctx, gid, `run:${runId}`, async () => {
    const run = await loadQuiz(ctx, gid, uid, runId);
    if (run.status !== "playing" || run.mode !== "robot") return quizView(run, ctx.now());
    const total = (run.questions[run.index].clues ?? []).length;
    if (run.cluesShown < total) {
      run.cluesShown++;
      await saveQuiz(ctx, run);
    }
    return quizView(run, ctx.now());
  });
}

export async function quizAnswer(ctx: Ctx, gid: string, uid: string, runId: string, choice: string | null): Promise<QuizView> {
  return withLock(ctx, gid, `run:${runId}`, async () => {
    const run = await loadQuiz(ctx, gid, uid, runId);
    const now = ctx.now();
    if (run.status !== "playing") return quizView(run, now);
    const q = run.questions[run.index];
    const cfg = cfgOf(run.mode);
    const elapsed = Math.max(0, now - run.shownAt);
    const late = elapsed > cfg.questionMs + C.quiz.graceMs;
    const given = !late && typeof choice === "string" && q.options.some((o) => o.id === choice) ? choice : null;
    const correct = given === q.answer;
    const points = correct ? (run.mode === "robot" ? robotPoints(run.cluesShown) : potesPoints(elapsed)) : 0;
    run.score += points;
    if (correct) run.correct++;
    run.lastReveal = { answer: q.answer, choice: given, correct, points, cardId: q.targetId ?? q.options.find((o) => o.id === q.answer)?.cardId ?? q.cardIds?.[0] };
    run.index++;
    run.cluesShown = 1;
    run.shownAt = now + REVEAL_MS;
    if (run.index >= run.questions.length) {
      run.status = "done";
      await finishQuiz(ctx, run);
    }
    await saveQuiz(ctx, run);
    return quizView(run, now);
  });
}

async function finishQuiz(ctx: Ctx, run: QuizRun): Promise<void> {
  const { gid, uid, mode } = run;
  const total = run.questions.length;
  const { coins, perfect } = quizCoins(mode, run.score, run.correct, total);
  const outcome: GameOutcome = emptyOutcome();
  outcome.earned = coins;
  const res = await payCapped(ctx, gid, uid, coins);
  outcome.paid = res.paid;
  outcome.capped = res.capped;
  if (perfect) outcome.bonus.push({ label: "Sans-faute", coins: cfgOf(mode).perfectBonus, included: true });
  outcome.line = quizVerdict(total ? run.correct / total : 0);

  const key = MK.board(gid, mode);
  const [mine, top] = await Promise.all([ctx.store.zscore(key, uid), ctx.store.ztop(key, 1)]);
  if (run.score > 0) {
    await ctx.store.zadd(key, uid, run.score, { best: true });
    if (!top.length || run.score > top[0].score) outcome.record = "groupe";
    else if (mine !== null && run.score > mine) outcome.record = "perso";
  }

  const name = await nameOf(ctx, uid);
  const game = GAMES[mode].name;
  if (perfect) await journal(ctx, gid, "quiz", fill(JOURNAL.quizPerfect, { name, game }));
  else if (outcome.record === "groupe") await journal(ctx, gid, "quiz", fill(JOURNAL.quiz, { name, n: run.score, game }));

  const events: MinigameEvent[] = [{ kind: "minigame.played", id: `mg:quiz:${run.id}` }];
  if (perfect) events.push({ kind: "quiz.perfect", id: `mg:quiz:${run.id}:parfait` });
  run.outcome = await closeGame(ctx, gid, uid, outcome, events);
  run.paid = outcome.paid;
}

/**
 * Chemin de stockage de la photo d'un suspect, si le joueur a le droit de la voir maintenant :
 * c'est sa partie, et l'indice « photo » est déjà révélé (ou la question est déjà corrigée).
 */
export async function quizPhoto(ctx: Ctx, gid: string, uid: string, runId: string, index: number): Promise<string> {
  const run = await loadQuiz(ctx, gid, uid, runId);
  const q = run.questions[index];
  if (!q || !q.targetId) fail(404, "Pas de photo.");
  const firstPhoto = (q.clues ?? []).findIndex((c) => c.kind === "photo");
  const answered = index < run.index;
  const revealed = index === run.index && firstPhoto >= 0 && run.cluesShown > firstPhoto;
  if (!answered && !revealed) fail(403, "Cet indice n'est pas encore révélé.");
  const pool = await loadPool(ctx, gid);
  const card = pool.byId.get(q!.targetId!);
  if (!card?.photo) fail(404, "Pas de photo.");
  return card!.photo!;
}
