/**
 * Draft : choisir ses cartes parmi celles de tout le groupe (Arène et tournois en mode draft),
 * et fabriquer les adversaires de l'Arène.
 */
import { BOT_LEVELS, botTeam, cardPower } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { ARENA, TOURNAMENT } from "../copy.ts";
import type { Card, FighterCard, Side } from "../types.ts";
import { clamp, pick, randomOf, shuffle } from "../util.ts";
import { personKeyOf, toFighter } from "./pool.ts";

/**
 * Cartes proposées à chaque tour de draft. Dans un même tour, trois personnes différentes
 * si le groupe le permet ; d'un tour à l'autre, on évite de reproposer une carte déjà vue.
 */
export function draftOffers(cards: readonly Card[], seed: number, rounds: number, perRound: number): string[][] {
  const rand = randomOf(seed);
  const offers: string[][] = [];
  const seen = new Set<string>();
  for (let r = 0; r < rounds; r++) {
    const fresh = shuffle(cards.filter((c) => !seen.has(c.id)), rand);
    const rest = shuffle(cards.filter((c) => seen.has(c.id)), rand);
    const round: Card[] = [];
    const people = new Set<string>();
    // Premier passage : personnes différentes. Second passage : on complète avec ce qui reste.
    for (const strict of [true, false]) {
      for (const c of [...fresh, ...rest]) {
        if (round.length >= perRound) break;
        if (round.some((x) => x.id === c.id)) continue;
        if (strict && people.has(personKeyOf(c))) continue;
        round.push(c);
        people.add(personKeyOf(c));
      }
    }
    for (const c of round) seen.add(c.id);
    offers.push(round.map((c) => c.id));
  }
  return offers;
}

/** Choix automatique quand le temps est écoulé : la carte la plus puissante. */
export function autoPick(offer: readonly Card[]): Card | null {
  return [...offer].sort((a, b) => cardPower(b) - cardPower(a))[0] ?? null;
}

/** Copie d'une carte dont les stats sont multipliées : sert à doser les équipes sauvages. */
export function scaled(card: FighterCard, mult: number): FighterCard {
  const s = card.stats;
  const m = (x: number) => Math.max(1, Math.round(x * mult));
  return { ...card, stats: { pv: m(s.pv), atk: m(s.atk), def: m(s.def), vit: m(s.vit) } };
}

/** Équipe de la maison, pour compléter un tournoi ou un groupe trop petit. */
export function houseTeam(seed: number, level = 1): FighterCard[] {
  const lvl = BOT_LEVELS[clamp(level, 0, BOT_LEVELS.length - 1)];
  return botTeam(lvl, seed).map((c, i) => ({
    id: `bot-${seed}-${i}`,
    nickname: c.nickname,
    title: c.title,
    type: c.type,
    rarity: lvl.rarity,
    holo: false,
    stats: c.stats,
    xp: c.xp,
    abilities: c.abilities,
    bot: true,
  }));
}

/**
 * Adversaire sauvage de l'Arène : trois vraies cartes du groupe, dosées selon l'avancée du joueur.
 * `avoid` écarte les cartes que le joueur a lui-même draftées, quand c'est possible.
 */
export function wildTeam(cards: readonly Card[], seed: number, wins: number, avoid: ReadonlySet<string> = new Set()): Side {
  const rand = randomOf(seed);
  const mult = C.arena.wildScale[clamp(wins, 0, C.arena.wildScale.length - 1)];
  const others = shuffle(cards.filter((c) => !avoid.has(c.id)), rand);
  const deck = others.length >= C.arena.lineup ? others : shuffle(cards, rand);
  const team = deck.slice(0, C.arena.lineup).map((c) => scaled({ ...toFighter(c), id: `wild-${c.id}` }, mult));
  if (team.length < C.arena.lineup) return { label: ARENA.wild, uid: null, cards: houseTeam(seed, Math.min(2, wins)) };
  return { label: ARENA.wild, uid: null, cards: team };
}

export function arenaReward(wins: number): number {
  return C.arena.rewards[clamp(wins, 0, C.arena.rewards.length - 1)];
}

/** Nom d'un concurrent de la maison dans un tournoi. */
export function houseName(seed: number, taken: ReadonlySet<string>): string {
  const rand = randomOf(seed);
  const free = TOURNAMENT.bots.filter((n) => !taken.has(n + TOURNAMENT.botSuffix));
  return pick(rand, free.length ? free : TOURNAMENT.bots) + TOURNAMENT.botSuffix;
}
