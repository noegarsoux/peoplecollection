/**
 * Le Ring : affiches des combats d'exhibition, cotes et gains.
 *
 * Le bookmaker estime la probabilité de victoire en rejouant le combat des centaines de fois,
 * puis propose des cotes un peu en dessous du juste prix (sa marge). Le combat qui compte est
 * tiré avec une autre graine, inconnue jusqu'à la fermeture des paris.
 */
import { cardPower } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { RING, fill, say } from "../copy.ts";
import type { Card, Side } from "../types.ts";
import type { Rand } from "../util.ts";
import { clamp, groupBy, int, pick, randomOf, shuffle } from "../util.ts";
import type { FightEngine } from "./fight.ts";
import { fight as defaultFight } from "./fight.ts";
import { teamPower, toFighter } from "./pool.ts";

/** Probabilité que le côté 0 gagne, lissée pour ne jamais valoir 0 ou 1. */
export function winProbability(a: Side, b: Side, seed: number, simulations: number = C.bets.simulations, engine: FightEngine = defaultFight): number {
  let wins = 0;
  for (let i = 0; i < simulations; i++) if (engine(a.cards, b.cards, seed + i * 7919).winner === 0) wins++;
  return (wins + 2) / (simulations + 4);
}

/**
 * Cotes décimales (mise comprise) des deux côtés.
 * Une cote ne dépasse jamais le juste prix 1/p : aucun pari n'est gagnant en moyenne.
 */
export function oddsFor(p: number, margin: number = C.bets.margin): [number, number] {
  const one = (q: number) => {
    const fair = 1 / clamp(q, 0.001, 0.999);
    const priced = Math.floor(fair * (1 - margin) * 100) / 100;
    return clamp(priced, C.bets.minOdds, C.bets.maxOdds);
  };
  return [one(p), one(1 - p)];
}

/** Ce que rapporte un pari gagnant, mise comprise. */
export const payoutOf = (stake: number, odds: number) => Math.floor(stake * odds);

export function validStake(stake: unknown): number | null {
  const n = Math.floor(Number(stake));
  if (!Number.isFinite(n) || n < C.bets.minStake || n > C.bets.maxStake) return null;
  return n;
}

// ---------------------------------------------------------------------------
// Affiches

export type Poster = { title: string; hook: string; sides: [Side, Side] };

type Names = Record<string, string>;
type Format = (cards: readonly Card[], names: Names, rand: Rand) => Poster | null;

const side = (label: string, cards: readonly Card[], uid?: string): Side => ({ label, uid: uid ?? null, cards: cards.map(toFighter) });
const poster = (rand: Rand, key: keyof typeof RING.formats, vars: Record<string, string>, sides: [Side, Side]): Poster => ({
  title: fill(RING.formats[key].title, vars),
  hook: say(rand, RING.formats[key].hooks),
  sides,
});

/**
 * Le moteur de combat pardonne peu : dix pour cent de puissance d'écart et le résultat est presque
 * écrit. Pour qu'un pari ait un intérêt, chaque affiche cherche donc deux équipes de force voisine :
 * parmi quelques tirages, on garde les deux équipes aux puissances les plus proches.
 */
function closest(la: readonly Card[], lb: readonly Card[], n: number, rand: Rand): [Card[], Card[]] {
  let best: [Card[], Card[]] = [la.slice(0, n), lb.slice(0, n)];
  let gap = Infinity;
  for (let i = 0; i < 16; i++) {
    const a = shuffle(la, rand).slice(0, n);
    const b = shuffle(lb, rand).slice(0, n);
    const g = Math.abs(teamPower(a) - teamPower(b));
    if (g < gap) {
      gap = g;
      best = [a, b];
    }
  }
  return best;
}

/** Partage un paquet en deux équipes égales en nombre, aux puissances les plus proches possible. */
function fairSplit(deck: readonly Card[], rand: Rand): [Card[], Card[]] {
  const n = Math.floor(deck.length / 2);
  const total = deck.slice(0, 2 * n);
  const splits: { a: Card[]; b: Card[]; gap: number }[] = [];
  // Tous les partages qui laissent la première carte dans le coin rouge (sinon chaque partage sort deux fois).
  for (let mask = 0; mask < 1 << total.length; mask++) {
    if (!(mask & 1)) continue;
    const a = total.filter((_, i) => mask & (1 << i));
    if (a.length !== n) continue;
    const b = total.filter((_, i) => !(mask & (1 << i)));
    splits.push({ a, b, gap: Math.abs(teamPower(a) - teamPower(b)) });
  }
  splits.sort((x, y) => x.gap - y.gap);
  // Un des deux meilleurs partages, pour ne pas toujours servir le même.
  const chosen = splits[Math.min(splits.length - 1, int(rand, 2))];
  return [chosen.a, chosen.b];
}

const formats: Format[] = [
  // Deux types qui s'affrontent.
  (cards, _names, rand) => {
    const byType = [...groupBy(cards, (c) => c.type).entries()].filter(([, list]) => list.length >= 2);
    if (byType.length < 2) return null;
    const [[ta, la], [tb, lb]] = shuffle(byType, rand);
    const [a, b] = closest(la, lb, Math.min(3, la.length, lb.length), rand);
    const plural = (t: string) => (t.endsWith("s") ? t : `${t}s`);
    return poster(rand, "types", { a: plural(ta), b: plural(tb) }, [side(`Les ${plural(ta)}`, a), side(`Les ${plural(tb)}`, b)]);
  },
  // Deux collections de joueurs.
  (cards, names, rand) => {
    const byOwner = [...groupBy(cards, (c) => c.ownerId).entries()].filter(([uid, list]) => list.length >= 2 && names[uid]);
    if (byOwner.length < 2) return null;
    const [[ua, la], [ub, lb]] = shuffle(byOwner, rand);
    const [a, b] = closest(la, lb, Math.min(3, la.length, lb.length), rand);
    return poster(rand, "ecuries", { a: names[ua], b: names[ub] }, [side(`Écurie de ${names[ua]}`, a, ua), side(`Écurie de ${names[ub]}`, b, ub)]);
  },
  // Un contre un, entre deux cartes de force voisine.
  (cards, _names, rand) => {
    const ranked = [...cards].sort((x, y) => cardPower(x) - cardPower(y));
    const i = int(rand, ranked.length);
    const a = ranked[i];
    const rivals = ranked.filter((c, j) => j !== i && Math.abs(j - i) <= 3 && c.nickname !== a.nickname);
    if (!rivals.length) return null;
    const b = pick(rand, rivals);
    return poster(rand, "duel", { a: a.nickname, b: b.nickname }, [side(a.nickname, [a]), side(b.nickname, [b])]);
  },
  // Six cartes au hasard, réparties au plus juste.
  (cards, _names, rand) => {
    if (cards.length < 4) return null;
    const [a, b] = fairSplit(shuffle(cards, rand).slice(0, 6), rand);
    return poster(rand, "melee", {}, [side("Coin rouge", a), side("Coin jaune", b)]);
  },
  // Les plus vieilles cartes contre les plus récentes.
  (cards, _names, rand) => {
    if (cards.length < 8) return null;
    const byAge = [...cards].sort((x, y) => x.createdAt - y.createdAt);
    const half = Math.min(6, Math.floor(byAge.length / 2));
    const [a, b] = closest(byAge.slice(0, half), byAge.slice(-half), 3, rand);
    return poster(rand, "generations", {}, [side("La vieille garde", a), side("La relève", b)]);
  },
  // Une grosse carte seule contre deux petites.
  (cards, _names, rand) => {
    if (cards.length < 5) return null;
    const ranked = [...cards].sort((x, y) => cardPower(y) - cardPower(x));
    const star = ranked[int(rand, Math.min(3, ranked.length))];
    const rest = shuffle(ranked.filter((c) => c.id !== star.id && c.nickname !== star.nickname), rand);
    if (rest.length < 2) return null;
    return poster(rand, "seul", { a: star.nickname }, [side(star.nickname, [star]), side("La meute", rest.slice(0, 2))]);
  },
];

export type Proposal = Poster & { p: number; odds: [number, number] };

/**
 * Tire une affiche pour le Ring. On essaie plusieurs formats et on garde le combat le plus
 * indécis : un pari n'a d'intérêt que si les deux côtés peuvent gagner.
 */
export function proposeFight(cards: readonly Card[], names: Names, seed: number, engine: FightEngine = defaultFight): Proposal | null {
  if (cards.length < 2) return null;
  const rand = randomOf(seed);
  let best: { poster: Poster; p: number } | null = null;
  for (let attempt = 0; attempt < 14; attempt++) {
    const made = pick(rand, formats)(cards, names, rand);
    if (!made || !made.sides[0].cards.length || !made.sides[1].cards.length) continue;
    const p = winProbability(made.sides[0], made.sides[1], Math.floor(rand() * 1e9), 48, engine);
    if (!best || Math.abs(p - 0.5) < Math.abs(best.p - 0.5)) best = { poster: made, p };
    if (Math.abs(p - 0.5) <= 0.2) break;
  }
  if (!best) return null;
  // La cote se calcule sur la probabilité arrondie, celle qui est enregistrée avec le combat.
  const p = Math.round(winProbability(best.poster.sides[0], best.poster.sides[1], Math.floor(rand() * 1e9), C.bets.simulations, engine) * 1000) / 1000;
  return { ...best.poster, p, odds: oddsFor(p) };
}
