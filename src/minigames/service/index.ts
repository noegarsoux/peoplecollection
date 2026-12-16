/**
 * Point d'entrée du serveur des mini-jeux : assemble les services autour d'un magasin de données,
 * d'une horloge et du moteur de combat. Les tests passent un magasin en mémoire et une horloge
 * qu'ils avancent à la main.
 */
import { fight } from "../engine/fight.ts";
import type { FightEngine } from "../engine/fight.ts";
import type { Store } from "../store.ts";
import type { HlGuess, QuizMode } from "../types.ts";
import { arenaAbandon, arenaFight, arenaPick, arenaStart } from "./arena.ts";
import type { Ctx } from "./context.ts";
import { duelFinish } from "./duel.ts";
import type { DuelInput } from "./duel.ts";
import { hlCash, hlGuess, hlStart } from "./hl.ts";
import { badge, boards, hubState, liveState, poolView, setPrefs } from "./hub.ts";
import { quizAnswer, quizClue, quizPhoto, quizStart } from "./quiz.ts";
import { expressFight, getFight, placeBet } from "./ring.ts";
import { tournamentCancel, tournamentCreate, tournamentGet, tournamentJoin, tournamentLeave, tournamentPick, tournamentStart } from "./tournament.ts";

export type ServiceDeps = { store: Store; now?: () => number; engine?: FightEngine; cacheMs?: number };

export function createService(deps: ServiceDeps) {
  const ctx: Ctx = { store: deps.store, now: deps.now ?? (() => Date.now()), engine: deps.engine ?? fight, cacheMs: deps.cacheMs ?? 0 };
  return {
    ctx,
    state: (gid: string, uid: string) => hubState(ctx, gid, uid),
    live: (gid: string, uid: string) => liveState(ctx, gid, uid),
    badge: (gid: string, uid: string) => badge(ctx, gid, uid),
    pool: (gid: string) => poolView(ctx, gid),
    boards: (gid: string) => boards(ctx, gid),
    setPrefs: (gid: string, uid: string, input: { optOut?: unknown }) => setPrefs(ctx, gid, uid, input),

    hlStart: (gid: string, uid: string, daily: boolean) => hlStart(ctx, gid, uid, daily),
    hlGuess: (gid: string, uid: string, runId: string, guess: HlGuess | "temps") => hlGuess(ctx, gid, uid, runId, guess),
    hlCash: (gid: string, uid: string, runId: string) => hlCash(ctx, gid, uid, runId),

    quizStart: (gid: string, uid: string, mode: QuizMode) => quizStart(ctx, gid, uid, mode),
    quizClue: (gid: string, uid: string, runId: string) => quizClue(ctx, gid, uid, runId),
    quizAnswer: (gid: string, uid: string, runId: string, choice: string | null) => quizAnswer(ctx, gid, uid, runId, choice),
    quizPhoto: (gid: string, uid: string, runId: string, index: number) => quizPhoto(ctx, gid, uid, runId, index),

    fight: (gid: string, uid: string, fightId: string) => getFight(ctx, gid, uid, fightId),
    expressFight: (gid: string, uid: string) => expressFight(ctx, gid, uid),
    placeBet: (gid: string, uid: string, fightId: string, side: unknown, stake: unknown) => placeBet(ctx, gid, uid, fightId, side, stake),

    arenaStart: (gid: string, uid: string) => arenaStart(ctx, gid, uid),
    arenaPick: (gid: string, uid: string, cardId: unknown) => arenaPick(ctx, gid, uid, cardId),
    arenaFight: (gid: string, uid: string, lineup: unknown) => arenaFight(ctx, gid, uid, lineup),
    arenaAbandon: (gid: string, uid: string) => arenaAbandon(ctx, gid, uid),

    tournament: (gid: string, uid: string, tid: string) => tournamentGet(ctx, gid, uid, tid),
    tournamentCreate: (gid: string, uid: string, input: { name?: unknown; size?: unknown; fee?: unknown; mode?: unknown }) => tournamentCreate(ctx, gid, uid, input),
    tournamentJoin: (gid: string, uid: string, tid: string) => tournamentJoin(ctx, gid, uid, tid),
    tournamentLeave: (gid: string, uid: string, tid: string) => tournamentLeave(ctx, gid, uid, tid),
    tournamentStart: (gid: string, uid: string, tid: string) => tournamentStart(ctx, gid, uid, tid),
    tournamentCancel: (gid: string, uid: string, tid: string) => tournamentCancel(ctx, gid, uid, tid),
    tournamentPick: (gid: string, uid: string, tid: string, cardId: unknown) => tournamentPick(ctx, gid, uid, tid, cardId),

    duelFinish: (gid: string, uid: string, input: DuelInput) => duelFinish(ctx, gid, uid, input),
  };
}

export type Service = ReturnType<typeof createService>;
