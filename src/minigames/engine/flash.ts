/**
 * Flash : duel de réflexes à deux sur un seul téléphone.
 *
 * Une consigne s'affiche (« tape quand tu vois un type Chaos »), puis les cartes défilent.
 * Le premier qui tape sa moitié d'écran quand la carte correspond marque le point.
 * Taper sur une mauvaise carte donne le point à l'adversaire.
 */
import { RARITIES, rarityIndex, rarityOf } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { DUEL, fill } from "../copy.ts";
import type { Card, StatId } from "../types.ts";
import type { Rand } from "../util.ts";
import { groupBy, pick, shuffle } from "../util.ts";
import { CARD_STATS, STAT_LABEL, personKeyOf, statValue } from "./pool.ts";

export type FlashRule =
  | { kind: "type"; value: string }
  | { kind: "rarity"; value: string }
  | { kind: "person"; value: string; key: string }
  | { kind: "holo" }
  | { kind: "stat"; stat: StatId; value: number };

export function matchesRule(rule: FlashRule, card: Card): boolean {
  switch (rule.kind) {
    case "type":
      return card.type === rule.value;
    case "rarity":
      return rarityIndex(card.rarity) >= rarityIndex(rule.value);
    case "person":
      return personKeyOf(card) === rule.key;
    case "holo":
      return card.holo;
    case "stat":
      return statValue(card, rule.stat) > rule.value;
  }
}

export function ruleLabel(rule: FlashRule): string {
  const t = DUEL.flash.rules;
  switch (rule.kind) {
    case "type":
      return fill(t.type, { value: rule.value });
    case "rarity":
      return fill(t.rarity, { value: rarityOf(rule.value).label });
    case "person":
      return fill(t.person, { value: rule.value });
    case "holo":
      return t.holo;
    case "stat":
      return fill(t.stat, { stat: STAT_LABEL[rule.stat], value: rule.value });
  }
}

export const ruleId = (rule: FlashRule) => `${rule.kind}:${"value" in rule ? rule.value : ""}:${rule.kind === "stat" ? rule.stat : ""}`;

/** Toutes les consignes jouables : celles que 12 % à 60 % des cartes respectent. */
export function candidateRules(cards: readonly Card[]): FlashRule[] {
  const out: FlashRule[] = [];
  for (const type of new Set(cards.map((c) => c.type))) out.push({ kind: "type", value: type });
  for (const r of RARITIES.slice(1)) out.push({ kind: "rarity", value: r.id });
  for (const [key, list] of groupBy<Card>(cards, personKeyOf)) out.push({ kind: "person", value: list[0].nickname, key });
  out.push({ kind: "holo" });
  for (const stat of CARD_STATS) {
    const values = cards.map((c) => statValue(c, stat)).sort((a, b) => a - b);
    // Seuil rond autour du tiers supérieur.
    const cut = values[Math.floor(values.length * 0.66)] ?? 0;
    const step = stat === "pv" ? 10 : 5;
    out.push({ kind: "stat", stat, value: Math.floor(cut / step) * step });
  }
  return out.filter((rule) => {
    const share = cards.filter((c) => matchesRule(rule, c)).length / Math.max(1, cards.length);
    return share >= 0.12 && share <= 0.6;
  });
}

/** Tire une consigne différente des précédentes. Avec un tout petit groupe, retombe sur le type le plus fréquent. */
export function pickRule(cards: readonly Card[], rand: Rand, used: ReadonlySet<string> = new Set()): FlashRule {
  const all = candidateRules(cards);
  const fresh = all.filter((r) => !used.has(ruleId(r)));
  // On varie les familles : une famille au hasard d'abord, puis une consigne dedans.
  const pool = fresh.length ? fresh : all;
  if (pool.length) {
    const kinds = [...new Set(pool.map((r) => r.kind))];
    const kind = pick(rand, kinds);
    return pick(rand, pool.filter((r) => r.kind === kind));
  }
  const byType = [...groupBy(cards, (c) => c.type).entries()].sort((a, b) => b[1].length - a[1].length);
  return { kind: "type", value: byType[0]?.[0] ?? "Chaos" };
}

export type FlashSlot = { cardId: string; match: boolean };

/**
 * Suite de cartes pour une consigne. La première n'est jamais la bonne, et il n'y a jamais
 * plus de `maxGap` mauvaises cartes d'affilée : l'attente reste courte.
 */
export function buildSequence(cards: readonly Card[], rule: FlashRule, rand: Rand, length = 40): FlashSlot[] {
  const cfg = C.duel.reflex;
  const good = cards.filter((c) => matchesRule(rule, c));
  const bad = cards.filter((c) => !matchesRule(rule, c));
  if (!good.length || !bad.length) return [];
  const out: FlashSlot[] = [];
  let gap = 0;
  let deckGood = shuffle(good, rand);
  let deckBad = shuffle(bad, rand);
  for (let i = 0; i < length; i++) {
    const match = i > 0 && (gap >= cfg.maxGap || rand() < cfg.matchChance);
    if (match) {
      if (!deckGood.length) deckGood = shuffle(good, rand);
      out.push({ cardId: deckGood.pop()!.id, match: true });
      gap = 0;
    } else {
      if (!deckBad.length) deckBad = shuffle(bad, rand);
      let card = deckBad.pop()!;
      // Pas deux fois la même carte de suite quand on peut l'éviter.
      if (out[i - 1]?.cardId === card.id && deckBad.length) {
        const swap = deckBad.pop()!;
        deckBad.push(card);
        card = swap;
      }
      out.push({ cardId: card.id, match: false });
      gap++;
    }
  }
  return out;
}

/** Durée d'affichage de la n-ième carte : ça accélère jusqu'à un plancher. */
export function slotMs(n: number): number {
  const cfg = C.duel.reflex;
  return Math.max(cfg.minMs, Math.round(cfg.startMs * Math.pow(cfg.speedUp, n)));
}
