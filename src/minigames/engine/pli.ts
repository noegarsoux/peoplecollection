/**
 * Le Pli : duel à deux sur un seul téléphone.
 *
 * Chacun a cinq cartes, visibles des deux joueurs. À chaque manche une stat est tirée au sort,
 * celui qui a la main pose une carte, l'autre répond. La plus forte valeur prend le pli
 * (égalité : le pli reste à celui qui a ouvert) et ouvre la manche suivante.
 * Tout est à découvert sauf la stat des manches à venir : garder sa meilleure carte ou la jouer
 * tout de suite, c'est tout le jeu.
 */
import { cardPower } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import type { Card, StatId } from "../types.ts";
import { pick, randomOf, shuffle } from "../util.ts";
import { CARD_STATS, statValue } from "./pool.ts";

export type PliTrick = { stat: StatId; cards: [string, string]; values: [number, number]; leader: 0 | 1; winner: 0 | 1; tie: boolean };

export type PliState = {
  hands: [string[], string[]];
  /** Stat de chaque manche. Le navigateur ne montre que celle de la manche en cours. */
  stats: StatId[];
  trick: number;
  leader: 0 | 1;
  turn: 0 | 1;
  table: [string | null, string | null];
  score: [number, number];
  history: PliTrick[];
  done: boolean;
};

/**
 * Distribue deux mains de force comparable : les cartes tirées sont triées par puissance
 * puis réparties en serpent (A B B A A B B A A B).
 */
export function dealPli(cards: readonly Card[], seed: number, hand: number = C.duel.pli.hand): [string[], string[]] {
  const rand = randomOf(seed);
  const size = Math.min(hand, Math.floor(cards.length / 2));
  const drawn = shuffle(cards, rand).slice(0, size * 2).sort((a, b) => cardPower(b) - cardPower(a));
  const first = rand() < 0.5 ? 0 : 1;
  const hands: [string[], string[]] = [[], []];
  drawn.forEach((c, i) => {
    const serpent = i % 4 === 0 || i % 4 === 3 ? first : 1 - first;
    hands[serpent].push(c.id);
  });
  return hands;
}

export function newPli(hands: [string[], string[]], seed: number): PliState {
  const rand = randomOf(seed ^ 0x5bd1e995);
  const stats: StatId[] = [];
  for (let i = 0; i < hands[0].length; i++) {
    const options = CARD_STATS.filter((s) => s !== stats[i - 1]);
    stats.push(pick(rand, options));
  }
  const leader = (rand() < 0.5 ? 0 : 1) as 0 | 1;
  return { hands: [[...hands[0]], [...hands[1]]], stats, trick: 0, leader, turn: leader, table: [null, null], score: [0, 0], history: [], done: false };
}

export type CardLookup = (id: string) => Pick<Card, "stats" | "xp" | "holo"> | undefined;

/** Joue une carte. Renvoie le nouvel état, ou l'état inchangé si le coup n'est pas permis. */
export function playPli(state: PliState, player: 0 | 1, cardId: string, lookup: CardLookup): PliState {
  if (state.done || state.turn !== player || !state.hands[player].includes(cardId)) return state;
  const hands: [string[], string[]] = [[...state.hands[0]], [...state.hands[1]]];
  hands[player] = hands[player].filter((id) => id !== cardId);
  const table: [string | null, string | null] = [...state.table];
  table[player] = cardId;
  const other = (1 - player) as 0 | 1;
  if (table[other] === null) return { ...state, hands, table, turn: other };

  // Les deux cartes sont posées : on compte le pli.
  const stat = state.stats[state.trick];
  const value = (id: string) => {
    const card = lookup(id);
    return card ? statValue(card, stat) : 0;
  };
  const values: [number, number] = [value(table[0]!), value(table[1]!)];
  const tie = values[0] === values[1];
  const winner = (tie ? state.leader : values[0] > values[1] ? 0 : 1) as 0 | 1;
  const score: [number, number] = [...state.score];
  score[winner]++;
  const history = [...state.history, { stat, cards: [table[0]!, table[1]!] as [string, string], values, leader: state.leader, winner, tie }];
  const trick = state.trick + 1;
  const done = trick >= state.stats.length;
  return { ...state, hands, table: [null, null], score, history, trick, leader: winner, turn: winner, done };
}

/** Vainqueur de la partie, ou null en cas d'égalité (nombre pair de manches). */
export function pliWinner(state: PliState): 0 | 1 | null {
  if (!state.done || state.score[0] === state.score[1]) return null;
  return state.score[0] > state.score[1] ? 0 : 1;
}
