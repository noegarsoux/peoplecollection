/**
 * Fusion, évolution et libération de cartes : calculs purs sur le contrat Card de la base.
 * Les champs ajoutés (`stage`, `fusedFrom`) sont optionnels et ignorés par le reste du code.
 */
import { type Card, levelFromXp, rarityIndex, rarityOf, type Stats } from '@/lib/game';
import { ECONOMY as C } from './config';
import { EconomyError, higherRarity, personKeyOf } from './engine';
import type { Rarity } from './types';

export type EcoCard = Card & { stage?: number; fusedFrom?: string[] };

export const stageOf = (c: Pick<EcoCard, 'stage'>) => c.stage ?? 0;
export const stageName = (c: Pick<EcoCard, 'stage'>) => C.cards.stageNames[stageOf(c)];

const scale = (s: Stats, m: number): Stats => ({
  pv: Math.round(s.pv * m),
  atk: Math.round(s.atk * m),
  def: Math.round(s.def * m),
  vit: Math.round(s.vit * m),
});

/** Ce qui doit être identique pour fusionner : la personne (pote) ou le type (inconnu). */
export function fusionKey(c: EcoCard): string {
  const person = personKeyOf(c as EcoCard & { subjectKind?: string });
  return person ?? `inconnu:${c.type}`;
}

export interface FusionPlan {
  result: EcoCard;
  consumed: EcoCard[];
  cost: { coins: number; eclats: number };
}

/** 3 cartes de la même personne, même rareté, au même joueur -> 1 carte de la rareté suivante. */
export function planFusion(cards: EcoCard[], ownerId: string, rand: () => number = Math.random): FusionPlan {
  const F = C.cards.fusion;
  if (cards.length !== F.copies || new Set(cards.map((c) => c.id)).size !== F.copies)
    throw new EconomyError(400, `Il faut exactement ${F.copies} cartes différentes.`);
  if (cards.some((c) => c.ownerId !== ownerId)) throw new EconomyError(403, 'Tu ne peux fusionner que tes cartes.');
  const key = fusionKey(cards[0]);
  if (cards.some((c) => fusionKey(c) !== key))
    throw new EconomyError(400, 'Il faut 3 cartes de la même personne, ou 3 inconnus du même type.');
  const rarity = cards[0].rarity as Rarity;
  if (cards.some((c) => c.rarity !== rarity)) throw new EconomyError(400, 'Les 3 cartes doivent avoir la même rareté.');
  if (rarityIndex(rarity) >= rarityIndex(F.maxResult)) throw new EconomyError(400, `Impossible de fusionner des cartes ${rarityOf(rarity).label}.`);

  const sorted = [...cards].sort((a, b) => b.xp - a.xp || Number(b.holo) - Number(a.holo) || stageOf(b) - stageOf(a) || a.createdAt - b.createdAt);
  const [target, ...consumed] = sorted;
  const next = higherRarity(rarity);
  const ratio = rarityOf(next).budget / rarityOf(rarity).budget;
  const result: EcoCard = {
    ...target,
    rarity: next,
    stats: scale(target.stats, ratio),
    holo: cards.some((c) => c.holo) || rand() < F.holoChance,
    xp: Math.max(...cards.map((c) => c.xp)),
    wins: cards.reduce((s, c) => s + c.wins, 0),
    losses: cards.reduce((s, c) => s + c.losses, 0),
    stage: Math.max(...cards.map(stageOf)),
    fusedFrom: [...(target.fusedFrom ?? []), ...consumed.map((c) => c.id)],
  };
  return { result, consumed, cost: { coins: F.coins[rarity], eclats: F.eclats[rarity] } };
}

export interface EvolutionPlan {
  result: EcoCard;
  cost: { coins: number; eclats: number };
}

export function planEvolution(card: EcoCard, ownerId: string): EvolutionPlan {
  if (card.ownerId !== ownerId) throw new EconomyError(403, 'Tu ne peux faire évoluer que tes cartes.');
  const stage = stageOf(card);
  const step = C.cards.evolution[stage];
  if (!step) throw new EconomyError(400, 'Cette carte est déjà au stade Ultime.');
  const level = levelFromXp(card.xp);
  if (level < step.minLevel) throw new EconomyError(400, `Il faut que la carte soit niveau ${step.minLevel} (elle est niveau ${level}).`);
  return {
    result: { ...card, stage: stage + 1, stats: scale(card.stats, step.statMultiplier) },
    cost: { coins: step.coins, eclats: step.eclats },
  };
}

export function recycleValue(card: Pick<Card, 'rarity' | 'holo'>) {
  const r = card.rarity as Rarity;
  const m = card.holo ? 2 : 1;
  return { coins: C.coins.recycle[r] * m, eclats: C.eclats.recycle[r] * m };
}
