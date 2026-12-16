import { ECONOMY as C, type SeasonBoost } from './config';
import { DAY } from './time';
import type { Reward } from './types';

export interface SeasonInfo {
  id: number;
  name: string;
  boost: SeasonBoost;
  blurb: string;
  startsAt: number;
  endsAt: number;
}

/** Saison en cours à l'instant donné. La saison 1 commence le 30 novembre 2026. */
export function seasonAt(ms: number): SeasonInfo {
  const len = C.seasons.lengthDays * DAY;
  const idx = Math.max(0, Math.floor((ms - C.seasons.epochUtc) / len));
  const theme = C.seasons.themes[idx % C.seasons.themes.length];
  const startsAt = C.seasons.epochUtc + idx * len;
  return { id: idx + 1, name: theme.name, boost: theme.boost, blurb: theme.blurb, startsAt, endsAt: startsAt + len };
}

export function seasonInfo(id: number): SeasonInfo {
  return seasonAt(C.seasons.epochUtc + (id - 1) * C.seasons.lengthDays * DAY);
}

export function tierForPoints(points: number): number {
  return Math.min(C.seasons.tiers, Math.floor(points / C.seasons.pointsPerTier));
}

/** Récompense (gratuite, pas d'argent réel) du palier `tier` du pass de saison. */
export function seasonTierReward(seasonId: number, tier: number): Reward {
  const name = seasonInfo(seasonId).name;
  const reward: Reward = { coins: 15 };
  if (tier % 5 === 0) {
    reward.eclats = 20 + tier;
    reward.films = 1;
  }
  if (tier % 10 === 0) reward.cosmetic = `cadre:saison-${seasonId}:${tier}`;
  if (tier === 20) reward.title = `Vétéran · ${name}`;
  if (tier === C.seasons.tiers) {
    reward.title = `Champion · ${name}`;
    reward.cosmetic = `dos:saison-${seasonId}`;
    reward.eclats = 300;
  }
  return reward;
}
