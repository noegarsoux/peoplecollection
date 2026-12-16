import { ECONOMY as C } from './config';
import type { Reward } from './types';

/** XP pour passer du niveau `level` au suivant. */
export function xpToNext(level: number): number {
  return Math.round(C.levels.base * Math.pow(level, C.levels.exponent));
}

/** XP cumulée nécessaire pour atteindre `level` depuis le niveau 1. */
export function totalXpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpToNext(l);
  return total;
}

export function levelForXp(xp: number): number {
  let level = 1;
  let remaining = xp;
  while (level < C.levels.max && remaining >= xpToNext(level)) {
    remaining -= xpToNext(level);
    level++;
  }
  return level;
}

export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const floor = totalXpForLevel(level);
  const needed = level >= C.levels.max ? 0 : xpToNext(level);
  return { level, intoLevel: xp - floor, needed, ratio: needed ? (xp - floor) / needed : 1 };
}

/** Récompense en atteignant `level`. */
export function levelReward(level: number): Reward {
  const reward: Reward = { coins: C.coins.levelUp(level) };
  if (level % 5 === 0) {
    reward.eclats = level * 3;
    reward.films = 1;
  }
  const title = C.levels.titles[level];
  if (title) reward.title = title;
  return reward;
}
