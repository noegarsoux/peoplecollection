/**
 * Quitte ou double : le « plus ou moins » sur les stats des cartes du groupe.
 *
 * Chaque bon choix ajoute des jetons à la cagnotte. On peut encaisser à tout moment ;
 * une erreur ne laisse que la part mise à l'abri au dernier palier.
 */
import { MINIGAMES as C } from "../config.ts";
import type { Card, HlGuess, HlStep, StatId } from "../types.ts";
import { pick, randomOf, shuffle } from "../util.ts";
import { STAT_IDS, statValue } from "./pool.ts";

/**
 * Construit la série d'une partie. Les premières étapes sont faciles (gros écarts),
 * puis les écarts se resserrent : à partir de la 8e, on prend la stat la plus serrée.
 */
export function buildHlSteps(cards: readonly Card[], seed: number, count: number = C.hl.maxSteps): HlStep[] {
  if (cards.length < 2) return [];
  const rand = randomOf(seed);
  const window = Math.min(cards.length - 1, 6);
  const chain: Card[] = [];
  while (chain.length < count + 1) {
    const recent = new Set(chain.slice(-window).map((c) => c.id));
    chain.push(pick(rand, cards.filter((c) => !recent.has(c.id))));
  }

  const steps: HlStep[] = [];
  let last: StatId | null = null;
  for (let i = 0; i < count; i++) {
    const left = chain[i];
    const right = chain[i + 1];
    const gap = (s: StatId) => {
      const a = statValue(left, s);
      const b = statValue(right, s);
      return Math.abs(a - b) / Math.max(a, b, 1);
    };
    const differing = shuffle(STAT_IDS, rand).filter((s) => gap(s) > 0);
    const fresh = differing.filter((s) => s !== last);
    const options = fresh.length ? fresh : differing;
    let stat: StatId;
    if (!options.length) stat = pick(rand, STAT_IDS);
    else if (i < 3) stat = [...options].sort((a, b) => gap(b) - gap(a))[0];
    else if (i >= 8) stat = [...options].sort((a, b) => gap(a) - gap(b))[0];
    else stat = options[0];
    last = stat;
    steps.push({ left: left.id, right: right.id, stat, leftValue: statValue(left, stat), rightValue: statValue(right, stat) });
  }
  return steps;
}

/** Une égalité compte juste, quel que soit le choix. */
export function judgeHl(step: Pick<HlStep, "leftValue" | "rightValue">, guess: HlGuess): boolean {
  if (step.rightValue === step.leftValue) return true;
  return guess === "plus" ? step.rightValue > step.leftValue : step.rightValue < step.leftValue;
}

/** Cagnotte après `streak` bons choix. */
export function hlPot(streak: number): number {
  let pot = 0;
  for (let n = 1; n <= streak; n++) pot += C.hl.stepValue(n);
  return pot;
}

/** Part de la cagnotte à l'abri : celle du dernier palier franchi. */
export function hlSecured(streak: number): number {
  return hlPot(Math.floor(streak / C.hl.safeEvery) * C.hl.safeEvery);
}

/** Prochain palier de mise à l'abri. */
export function hlNextSafe(streak: number): number {
  return (Math.floor(streak / C.hl.safeEvery) + 1) * C.hl.safeEvery;
}
