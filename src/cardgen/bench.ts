// Banc d'équilibrage : simule des milliers de photos et de combats avec les vraies
// règles de lib/game.ts, et renvoie des taux qu'on peut afficher ou vérifier en test.
//
// Lancer : npm run bench:cardgen

import {
  ABILITY_KINDS,
  RARITIES,
  TYPES,
  buildAbilities,
  buildCardStats,
  rng,
  rollRarity,
  simulateBattle,
} from "../../lib/game.ts";
import type { AbilityKind, Analysis, CardType, RarityId, Stats } from "../../lib/game.ts";
import { SIGNAL_KEYS, auraFromSignals, biasFromSignals, typeFromSignals } from "./signals.ts";
import type { Signals } from "./signals.ts";

type Rand = () => number;

/** Tirage gaussien (Box-Muller). */
const gauss = (rand: Rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand());
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * Profils de notation. « typique » est un modèle bien calibré ; « gonfle » est un
 * modèle qui surnote tout, le défaut habituel des modèles de langage.
 */
export const PROFILES = {
  sobre: { mean: 3.2, sd: 1.8 },
  typique: { mean: 4.6, sd: 2.1 },
  gonfle: { mean: 6.8, sd: 1.6 },
  max: { mean: 10, sd: 0 },
} as const;
export type Profile = keyof typeof PROFILES;

export function sampleSignals(rand: Rand, profile: Profile = "typique"): Signals {
  const { mean, sd } = PROFILES[profile];
  const out = {} as Signals;
  for (const k of SIGNAL_KEYS) out[k] = Math.round(clamp(mean + sd * gauss(rand), 0, 10));
  return out;
}

export function rarityDistribution(profile: Profile, n: number, seed = 1): Record<RarityId, number> {
  const rand = rng(seed);
  const counts = Object.fromEntries(RARITIES.map((r) => [r.id, 0])) as Record<RarityId, number>;
  for (let i = 0; i < n; i++) counts[rollRarity(auraFromSignals(sampleSignals(rand, profile)), rand)]++;
  for (const k of Object.keys(counts) as RarityId[]) counts[k] = counts[k] / n;
  return counts;
}

export type BenchCard = {
  id: string;
  nickname: string;
  title: string;
  type: CardType;
  stats: Stats;
  abilities: ReturnType<typeof buildAbilities>;
  xp: number;
  holo: boolean;
  dominant: keyof Stats;
  kind1: AbilityKind;
  kind2: AbilityKind;
  rarity: RarityId;
};

/** Fabrique une carte comme le fait la route de capture, à partir de signaux simulés. */
export function makeCard(rand: Rand, rarity: RarityId, profile: Profile = "typique"): BenchCard {
  const signals = sampleSignals(rand, profile);
  const bias = biasFromSignals(signals);
  const kind1: AbilityKind = rand() < 0.75 ? "frappe" : "drain";
  const kind2 = ABILITY_KINDS[Math.floor(rand() * ABILITY_KINDS.length)];
  // Types tirés uniformément : en vrai c'est le modèle qui choisit, et on veut mesurer la roue des types seule.
  const type = TYPES[Math.floor(rand() * TYPES.length)];
  const analysis: Analysis = {
    title: "",
    type,
    aura: auraFromSignals(signals),
    bias,
    abilities: [
      { name: "A", description: "", kind: kind1 },
      { name: "B", description: "", kind: kind2 },
    ],
    flavor: "",
    traits: [],
  };
  const dominant = (Object.keys(bias) as Array<keyof Stats>).sort((a, b) => bias[b] - bias[a])[0];
  return {
    id: "x",
    nickname: "x",
    title: "x",
    type,
    stats: buildCardStats(analysis, rarity, rand),
    abilities: buildAbilities(analysis, rarity),
    xp: 0,
    holo: false,
    dominant,
    kind1,
    kind2,
    rarity,
  };
}

export function statReport(n: number, seed = 2) {
  const rand = rng(seed);
  const keys: Array<keyof Stats> = ["pv", "atk", "def", "vit"];
  const share = { pv: 0, atk: 0, def: 0, vit: 0 };
  const dominant = { pv: 0, atk: 0, def: 0, vit: 0 };
  let maxBudgetGap = 0;
  let minStat = Infinity;
  let maxShare = 0;
  for (let i = 0; i < n; i++) {
    const r = RARITIES[i % RARITIES.length];
    const c = makeCard(rand, r.id);
    const total = keys.reduce((s, k) => s + c.stats[k], 0);
    maxBudgetGap = Math.max(maxBudgetGap, Math.abs(total - r.budget) / r.budget);
    for (const k of keys) {
      share[k] += c.stats[k] / total / n;
      minStat = Math.min(minStat, c.stats[k]);
      maxShare = Math.max(maxShare, c.stats[k] / total);
    }
    dominant[c.dominant] += 1 / n;
  }
  return { share, dominant, maxBudgetGap, minStat, maxShare };
}

/** Moteur de combat à mesurer : renvoie 0 si la première équipe gagne, 1 sinon. */
export type Fight = (a: BenchCard[], b: BenchCard[], seed: number) => { winner: 0 | 1; rounds?: number };
export const defaultFight: Fight = (a, b, seed) => simulateBattle(a, b, seed);

class Tally {
  wins = new Map<string, number>();
  games = new Map<string, number>();
  add(key: string, won: boolean) {
    this.games.set(key, (this.games.get(key) ?? 0) + 1);
    if (won) this.wins.set(key, (this.wins.get(key) ?? 0) + 1);
  }
  rates(): Record<string, number> {
    return Object.fromEntries([...this.games].map(([k, g]) => [k, (this.wins.get(k) ?? 0) / g]));
  }
}

/** Combats à rareté égale : aucun profil de carte ne doit écraser les autres. */
export function sameRarityReport(fights: number, teamSize: 1 | 3, seed = 3, fight: Fight = defaultFight) {
  const rand = rng(seed);
  const byDominant = new Tally();
  const byType = new Tally();
  const byKind1 = new Tally();
  const byKind2 = new Tally();
  const bySide = new Tally();
  let rounds = 0;
  for (let i = 0; i < fights; i++) {
    const rarity = RARITIES[i % RARITIES.length].id;
    const teams = [0, 1].map(() => Array.from({ length: teamSize }, () => makeCard(rand, rarity)));
    const res = fight(teams[0], teams[1], Math.floor(rand() * 2 ** 31));
    rounds += (res.rounds ?? 0) / fights;
    bySide.add("premier", res.winner === 0);
    teams.forEach((team, side) => {
      for (const c of team) {
        const won = res.winner === side;
        byDominant.add(c.dominant, won);
        byType.add(c.type, won);
        byKind1.add(c.kind1, won);
        byKind2.add(c.kind2, won);
      }
    });
  }
  return {
    rounds,
    side: bySide.rates(),
    dominant: byDominant.rates(),
    type: byType.rates(),
    kind1: byKind1.rates(),
    kind2: byKind2.rates(),
  };
}

/** Taux de victoire d'une équipe de la rareté « a » contre une équipe de la rareté « b ». */
export function rarityMatchup(
  a: RarityId,
  b: RarityId,
  fights: number,
  teamSize: 1 | 3,
  seed = 4,
  fight: Fight = defaultFight,
): number {
  const rand = rng(seed);
  let wins = 0;
  for (let i = 0; i < fights; i++) {
    const ta = Array.from({ length: teamSize }, () => makeCard(rand, a));
    const tb = Array.from({ length: teamSize }, () => makeCard(rand, b));
    // On alterne le côté pour neutraliser un éventuel avantage du premier joueur.
    const flip = i % 2 === 1;
    const res = fight(flip ? tb : ta, flip ? ta : tb, Math.floor(rand() * 2 ** 31));
    if ((res.winner === 0) !== flip) wins++;
  }
  return wins / fights;
}

/** Avantage de type isolé : cartes identiques, seul le type change. */
export function typeAdvantage(fights: number, seed = 5, fight: Fight = defaultFight): number {
  const rand = rng(seed);
  let wins = 0;
  for (let i = 0; i < fights; i++) {
    const base = makeCard(rand, "rare");
    const strong = { ...base, type: TYPES[0] };
    const weak = { ...base, type: TYPES[1] };
    const flip = i % 2 === 1;
    const res = fight(flip ? [weak] : [strong], flip ? [strong] : [weak], Math.floor(rand() * 2 ** 31));
    if ((res.winner === 0) !== flip) wins++;
  }
  return wins / fights;
}

/** Répartition des types de secours, quand le modèle n'en donne pas de valide. */
export function fallbackTypeDistribution(n: number, seed = 6): Record<string, number> {
  const rand = rng(seed);
  const counts: Record<string, number> = Object.fromEntries(TYPES.map((t) => [t, 0]));
  const cats = ["tenue", "pose", "decor", "objet", "nourriture_boisson", "ambiance", "accessoire", "action"];
  for (let i = 0; i < n; i++) {
    const picked = cats.filter(() => rand() < 0.3);
    counts[typeFromSignals(sampleSignals(rand), picked)] += 1 / n;
  }
  return counts;
}
