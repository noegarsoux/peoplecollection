/**
 * Tournoi à élimination directe.
 *
 * Tout le tableau est joué d'un coup au coup d'envoi, avec des graines secrètes. Chaque match
 * a une heure de révélation : le serveur ne montre un résultat qu'une fois cette heure passée,
 * ce qui donne une retransmission en direct sans tâche de fond.
 */
import { MINIGAMES as C } from "../config.ts";
import type { Entrant, Match } from "../types.ts";
import { randomOf, shuffle } from "../util.ts";
import type { FightEngine } from "./fight.ts";
import { fight as defaultFight } from "./fight.ts";

export type Pacing = { firstRevealMs: number; betweenMatchesMs: number; betweenRoundsMs: number };

export const roundsOf = (size: number) => Math.log2(size);

/** Vainqueur d'un match, ou null si ses deux concurrents ne sont pas encore connus. */
export const winnerOf = (m: Match): number => (m.winner === 0 ? m.a : m.b);

/**
 * Joue tout le tableau. `entrants.length` doit valoir 4 ou 8.
 * Renvoie les matchs dans l'ordre de révélation ; `order` est le tirage au sort du tableau.
 */
export function playBracket(
  entrants: readonly Entrant[],
  seed: number,
  startAt: number,
  newId: (round: number, index: number) => { matchId: string; fightId: string },
  pacing: Pacing = C.tournament.pacing,
  engine: FightEngine = defaultFight,
): Match[] {
  const size = entrants.length;
  if (size !== 4 && size !== 8) throw new Error("Un tournoi se joue à 4 ou à 8.");
  const rand = randomOf(seed);
  const order = shuffle(entrants.map((_, i) => i), rand);
  const matches: Match[] = [];
  let alive = order;
  let clock = startAt;
  let opensAt = startAt;
  for (let round = 0; alive.length > 1; round++) {
    const next: number[] = [];
    for (let i = 0; i < alive.length; i += 2) {
      const a = alive[i];
      const b = alive[i + 1];
      const matchSeed = Math.floor(rand() * 2 ** 31) || 1;
      const winner = engine(entrants[a].team, entrants[b].team, matchSeed).winner;
      clock += i === 0 ? (round === 0 ? pacing.firstRevealMs : pacing.betweenRoundsMs) : pacing.betweenMatchesMs;
      const ids = newId(round, i / 2);
      matches.push({ id: ids.matchId, fightId: ids.fightId, round, index: i / 2, a, b, winner, seed: matchSeed, opensAt, revealAt: clock });
      next.push(winner === 0 ? a : b);
    }
    alive = next;
    // Les paris du tour suivant ouvrent quand le dernier match du tour est révélé.
    opensAt = clock;
  }
  return matches;
}

/** Classement final : vainqueur, finaliste, puis demi-finalistes (indices dans `entrants`). */
export function ranking(matches: readonly Match[]): number[] {
  const last = Math.max(...matches.map((m) => m.round));
  const final = matches.find((m) => m.round === last)!;
  const loserOf = (m: Match) => (m.winner === 0 ? m.b : m.a);
  const semis = matches.filter((m) => m.round === last - 1).map(loserOf);
  return [winnerOf(final), loserOf(final), ...semis];
}

/** Partage de la cagnotte. Les arrondis vont au vainqueur. */
export function prizeSplit(pot: number, size: number): number[] {
  const shares = C.tournament.split[size] ?? [1];
  const prizes = shares.map((s) => Math.floor(pot * s));
  prizes[0] += pot - prizes.reduce((a, b) => a + b, 0);
  return prizes;
}

/** Cagnotte : les mises des joueurs humains, plus le bonus de la maison. */
export function potOf(fee: number, humans: number, withBonus: boolean): { pot: number; bonus: number } {
  const bonus = withBonus ? humans * C.tournament.houseBonusPerHuman : 0;
  return { pot: fee * humans + bonus, bonus };
}
