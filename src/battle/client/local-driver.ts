import { chooseAction } from '../ai';
import { createBattle, resolve } from '../engine';
import type { BattleDriver, Difficulty, DriverSnapshot, MatchResult } from '../protocol';
import type { Action, BattleCardInput, BattleEvent, BattleState, SideId, VenueId } from '../types';

export interface LocalDriverOptions {
  you: { name: string; cards: BattleCardInput[] };
  foe: { name: string; cards: BattleCardInput[] };
  difficulty: Difficulty;
  seed?: number;
  venue?: VenueId;
  /** Réservé à la page de démo : force la hype de départ de ton camp. */
  debugHype?: number;
}

/** Combat entièrement dans le navigateur contre l'IA : entraînement sans récompense. */
export function createLocalDriver(opts: LocalDriverOptions): BattleDriver {
  const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
  const you: SideId = 'a';
  const foe: SideId = 'b';
  const first = createBattle({
    seed,
    venue: opts.venue,
    sides: [
      { playerId: 'local:you', name: opts.you.name, cards: opts.you.cards },
      { playerId: 'local:ia', name: opts.foe.name, cards: opts.foe.cards },
    ],
  });
  let state: BattleState = first.state;
  if (opts.debugHype !== undefined) state.sides[you].hype = Math.max(0, Math.min(100, opts.debugHype));
  const log: BattleEvent[] = [...first.events];
  const subs = new Set<(snap: DriverSnapshot) => void>();
  let steps = 0;
  let disposed = false;

  const result = (): MatchResult | null =>
    state.phase === 'over' && state.winner && state.endReason
      ? { winner: state.winner, reason: state.endReason, eloDelta: 0, coins: { a: 0, b: 0 }, xp: { a: 0, b: 0 }, turns: state.turn }
      : null;
  const snapshot = (events: BattleEvent[]): DriverSnapshot => ({
    state,
    events,
    waitingForFoe: false,
    foeSubmitted: false,
    deadline: null,
    result: result(),
  });
  const emit = (events: BattleEvent[]) => {
    if (disposed) return;
    const snap = snapshot(events);
    for (const cb of [...subs]) cb(snap);
  };
  const aiAction = () => chooseAction(state, foe, opts.difficulty, (seed + ++steps * 7919) | 0);
  const step = (mine?: Action) => {
    const fresh: BattleEvent[] = [];
    const run = (actions: Partial<Record<SideId, Action>>) => {
      const out = resolve(state, actions);
      state = out.state;
      fresh.push(...out.events);
    };
    const actions: Partial<Record<SideId, Action>> = {};
    if (mine) actions[you] = mine;
    if (state.awaiting[foe] && mine?.kind !== 'forfeit') actions[foe] = aiAction();
    run(actions);
    // L'IA remplace seule ses K.O. tant que ce n'est pas à toi de choisir.
    while (state.phase !== 'over' && !state.awaiting[you] && state.awaiting[foe]) run({ [foe]: aiAction() });
    log.push(...fresh);
    emit(fresh);
  };

  return {
    you,
    subscribe(cb) {
      subs.add(cb);
      cb(snapshot([...log]));
      return () => subs.delete(cb);
    },
    async act(action) {
      if (disposed || state.phase === 'over' || !state.awaiting[you]) return;
      step(action);
    },
    async forfeit() {
      if (disposed || state.phase === 'over') return;
      step({ kind: 'forfeit' });
    },
    dispose() {
      disposed = true;
      subs.clear();
    },
  };
}
