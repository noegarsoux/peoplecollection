import { ACHIEVEMENTS, achievementReward, counterValue, describe, TIER_NAMES } from './achievements';
import { ECONOMY as C } from './config';
import { levelProgress } from './levels';
import { questLabel } from './quests';
import { seasonAt, seasonTierReward, tierForPoints } from './seasons';
import { isSoiree, MINUTE } from './time';
import type { PlayerProgress, Reward } from './types';

/** Ce que l'écran Progression affiche. Sérialisable tel quel en JSON. */
export function buildView(
  p: PlayerProgress,
  now: number,
  extra: { board: { playerId: string; points: number }[]; scarcity: { legendaire: number; mythique: number } },
) {
  const season = seasonAt(now);
  const tier = tierForPoints(p.season.points);
  const cd = C.captures.samePersonCooldownMinutes * MINUTE;
  return {
    now,
    level: { ...levelProgress(p.xp), xp: p.xp },
    eclats: p.eclats,
    title: p.activeTitle,
    titles: p.titles,
    ledger: p.ledger.slice(0, 15),
    streak: p.streak,
    soiree: isSoiree(now),
    captures: {
      today: p.captures.capturesToday,
      dailyCap: C.captures.dailyCap,
      bonusFilms: p.captures.bonusFilms,
      filmPrice: C.captures.filmPrice,
      filmsBoughtToday: p.captures.filmsBoughtToday,
      maxFilmsBoughtPerDay: C.captures.maxFilmsBoughtPerDay,
      pity: {
        epicIn: Math.max(0, C.pity.epicAfter - p.captures.pity.sinceEpic),
        legendaryIn: Math.max(0, C.pity.legendaryAfter - p.captures.pity.sinceLegendary),
      },
      cooldowns: Object.entries(p.captures.lastCaptureOf)
        .filter(([, t]) => now - t < cd)
        .map(([personKey, t]) => ({ personKey, until: t + cd })),
    },
    quests: {
      rerollsLeft: Math.max(0, C.quests.freeRerollsPerDay - p.quests.rerollsToday),
      rerollPrice: C.quests.rerollPrice,
      daily: p.quests.daily.map((q) => ({ ...q, label: questLabel(q) })),
      weekly: p.quests.weekly.map((q) => ({ ...q, label: questLabel(q) })),
    },
    achievements: ACHIEVEMENTS.map((def) => {
      const reached = p.achievements[def.id] ?? 0;
      const hidden = def.secret && reached === 0;
      const value = counterValue(p, def.counter);
      const nextTarget = def.tiers[reached] ?? null;
      return {
        id: def.id,
        name: hidden ? '???' : def.name,
        description: hidden ? 'Succès secret' : describe(def, reached),
        secret: !!def.secret,
        tier: reached,
        tierName: TIER_NAMES[reached],
        maxTier: def.tiers.length,
        value: hidden ? null : value,
        nextTarget: hidden ? null : nextTarget,
        nextReward: nextTarget ? achievementReward(def, reached + 1) : null,
      };
    }),
    season: {
      id: season.id,
      name: season.name,
      blurb: season.blurb,
      endsAt: season.endsAt,
      points: p.season.points,
      tier,
      pointsPerTier: C.seasons.pointsPerTier,
      maxTier: C.seasons.tiers,
      tiers: Array.from({ length: C.seasons.tiers }, (_, i) => {
        const t = i + 1;
        const { seasonPoints: _sp, ...reward } = seasonTierReward(season.id, t) as Reward;
        return { tier: t, reward, unlocked: t <= tier, claimed: p.season.claimedTiers.includes(t) };
      }),
      leaderboard: extra.board,
      scarcity: {
        legendaire: { used: extra.scarcity.legendaire, cap: C.scarcityPerGroupPerSeason.legendaire ?? null },
        mythique: { used: extra.scarcity.mythique, cap: C.scarcityPerGroupPerSeason.mythique ?? null },
      },
      history: p.seasonHistory,
    },
  };
}

export type EconomyView = ReturnType<typeof buildView>;
