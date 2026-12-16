import { typeMultiplier } from '../../lib/game';
import { MOVES } from './data/moves';
import { STATUSES } from './data/statuses';
import { activeOf, legalActions, resolve } from './engine';
import type { Difficulty } from './protocol';
import { hashString, nextRandom } from './rng';
import type { Action, BattleState, SideId } from './types';

const other = (id: SideId): SideId => (id === 'a' ? 'b' : 'a');

/** Note un état du point de vue de `side` (plus c'est haut, mieux c'est). */
export function evaluate(state: BattleState, side: SideId): number {
  if (state.phase === 'over') return state.winner === side ? 1000 : state.winner === 'draw' ? 0 : -1000;
  const score = (id: SideId) => {
    const s = state.sides[id];
    let v = 0;
    for (const f of s.team) {
      if (f.fainted) continue;
      v += 30 + 100 * (f.hp / f.maxHp);
      if (f.slot === s.active) {
        for (const st of f.statuses) v += STATUSES[st.id].negative ? -6 : 5;
        v += 3 * (f.mods.atk + f.mods.def + f.mods.spd);
      }
    }
    return v + s.hype * 0.12 + s.energy * 1.2;
  };
  return score(side) - score(other(side));
}

function reseed(state: BattleState, salt: number): BattleState {
  return { ...state, rng: (hashString(`${state.turn}:${salt}`) ^ salt) >>> 0 || 1 };
}

/** Remplaçant après un K.O. : le meilleur rapport de type, puis les PV. */
function pickReplacement(state: BattleState, side: SideId, options: Action[]): Action {
  const me = state.sides[side];
  const foe = activeOf(state.sides[other(side)]);
  let best = options[0];
  let bestScore = -Infinity;
  for (const a of options) {
    if (a.kind !== 'switch') continue;
    const f = me.team[a.to];
    const s = typeMultiplier(f.type, foe.type) * 40 - typeMultiplier(foe.type, f.type) * 40 + (f.hp / f.maxHp) * 30;
    if (s > bestScore) {
      bestScore = s;
      best = a;
    }
  }
  return best;
}

/**
 * Choisit l'action de l'IA pour `side`. Déterministe pour un (état, seed) donné.
 * - facile : joue au hasard, avec un penchant pour taper.
 * - moyen  : simule chacun de ses coups contre la réponse la plus probable et prend le meilleur, avec quelques erreurs.
 * - dur    : simule chacun de ses coups contre toutes les réponses adverses et se couvre contre la pire.
 * L'IA ne connaît pas l'aléa à venir : elle simule avec ses propres tirages.
 */
export function chooseAction(state: BattleState, side: SideId, difficulty: Difficulty, seed: number): Action {
  const legal = legalActions(state, side);
  if (!legal.length) throw new Error("L'IA n'a aucune action possible.");
  if (legal.length === 1) return legal[0];
  const holder = { rng: (seed ^ hashString(`${state.turn}${side}`)) >>> 0 || 1 };
  const rnd = () => nextRandom(holder);
  if (state.phase === 'replace') {
    return difficulty === 'facile' ? legal[Math.floor(rnd() * legal.length)] : pickReplacement(state, side, legal);
  }

  if (difficulty === 'facile') {
    const hits = legal.filter((a) => a.kind === 'move' && MOVES[a.move].category === 'frappe');
    const pool = hits.length && rnd() < 0.7 ? hits : legal.filter((a) => a.kind !== 'switch' || rnd() < 0.3);
    return (pool.length ? pool : legal)[Math.floor(rnd() * (pool.length || legal.length))];
  }

  const foeId = other(side);
  const foeLegal = legalActions(state, foeId);
  // Réponses adverses envisagées : toutes en « dur », la frappe la plus forte disponible en « moyen ».
  let replies = foeLegal;
  if (difficulty === 'moyen') {
    const hits = foeLegal.filter((a) => a.kind === 'move' && MOVES[a.move].category === 'frappe');
    const strongest = hits.sort((x, y) => MOVES[(y as { move: string }).move].power - MOVES[(x as { move: string }).move].power)[0];
    replies = [strongest ?? foeLegal[0]];
  }
  const samples = difficulty === 'dur' ? 3 : 1;

  let best = legal[0];
  let bestScore = -Infinity;
  legal.forEach((mine, i) => {
    let worst = Infinity;
    let sum = 0;
    replies.forEach((theirs, j) => {
      let v = 0;
      for (let k = 0; k < samples; k++) {
        const sim = resolve(reseed(state, seed + i * 131 + j * 17 + k * 7919), { [side]: mine, [foeId]: theirs } as Record<SideId, Action>).state;
        v += evaluate(sim, side);
      }
      v /= samples;
      worst = Math.min(worst, v);
      sum += v;
    });
    const avg = replies.length ? sum / replies.length : 0;
    let score = difficulty === 'dur' ? 0.25 * worst + 0.75 * avg : avg;
    // Changer sans raison coûte un tour : léger malus pour éviter les allers-retours.
    if (mine.kind === 'switch') score -= 4;
    if (difficulty === 'moyen') score += (rnd() - 0.5) * 24;
    else score += (rnd() - 0.5) * 2;
    if (score > bestScore) {
      bestScore = score;
      best = mine;
    }
  });
  return best;
}
