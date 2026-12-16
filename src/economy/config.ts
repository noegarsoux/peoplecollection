import type { Rarity, Reward } from './types';

/**
 * Tous les réglages d'équilibrage au même endroit.
 * Changer une valeur ici suffit. `npm run sim:economy` montre l'effet sur une saison.
 *
 * Échelle des jetons alignée sur la base : départ 100, bonus quotidien 50,
 * +5 par capture, combat bot 10/20/35, PvP 30, entraînement 30 + 15 × niveau.
 */
const r = <T>(v: Record<Rarity, T>) => v;

export const ECONOMY = {
  timeZone: 'Europe/Paris',
  /** La journée de jeu se termine à 6h : une soirée compte pour un seul jour. */
  dayCutoffHour: 6,
  /** "Mode soirée" (heure de Paris) : XP boostée, la garantie de rareté avance deux fois plus vite. */
  soiree: { startHour: 21, endHour: 5, xpMultiplier: 1.5 },

  levels: {
    max: 100,
    /** XP pour passer du niveau n à n+1 = base × n^exponent. */
    base: 100,
    exponent: 1.45,
    titles: {
      3: 'Photographe amateur',
      8: 'Chasseur de potes',
      15: 'Paparazzi',
      25: 'Œil de lynx',
      40: 'Archiviste des soirées',
      60: 'Légende du groupe',
      100: 'Celui qui a tout vu',
    } as Record<number, string>,
  },

  xp: {
    capture: 50,
    captureRarityBonus: r({ commune: 0, 'peu-commune': 10, rare: 30, epique: 75, legendaire: 150, mythique: 300 }),
    holoBonus: 40,
    newPerson: 40,
    /** Bonus pour un·e inconnu·e croisé·e dans la rue : le cœur du jeu. */
    stranger: 50,
    beingCaptured: 20,
    battlePlayed: 15,
    battleWon: 30,
    pvpBonus: 15,
    trade: 25,
    fusion: 60,
    evolution: 80,
    recycle: 5,
    checkin: 10,
    external: {
      'bounty.won': 60,
      'vote.received': 15,
      'potedex.completed': 200,
      'collection.tier': 50,
      'goal.completed': 40,
      // Mini-jeux : une partie vaut un combat joué. Les plafonds du jour sont dans src/minigames/config.ts.
      'minigame.played': 15,
      'quiz.perfect': 40,
      'bet.won': 15,
      'arena.perfect': 100,
      'tournament.won': 60,
    } as Record<string, number>,
  },

  captures: {
    /** Plafond personnel de captures par journée de jeu, pellicules bonus comprises. */
    dailyCap: 12,
    /** Délai minimal avant de recapturer la même personne. */
    samePersonCooldownMinutes: 6 * 60,
    /** Copies max d'une même personne par semaine de jeu. */
    samePersonWeeklyCap: 4,
    filmPrice: 60,
    maxFilmsBoughtPerDay: 3,
    maxBonusFilms: 10,
  },

  /** Garanties de rareté : la malchance a une fin. */
  pity: {
    epicAfter: 20,
    legendaryAfter: 60,
  },

  /**
   * Rareté réelle : nombre max de cartes par groupe et par saison.
   * Au-delà, la carte est rétrogradée d'un cran. Le Mythique de la saison est unique.
   */
  scarcityPerGroupPerSeason: { legendaire: 5, mythique: 1 } as Partial<Record<Rarity, number>>,

  coins: {
    levelUp: (level: number) => 30 + level * 5,
    battleBonusPvp: 0,
    recycle: r({ commune: 5, 'peu-commune': 10, rare: 25, epique: 50, legendaire: 100, mythique: 200 }),
  },

  eclats: {
    recycle: r({ commune: 5, 'peu-commune': 12, rare: 30, epique: 80, legendaire: 200, mythique: 600 }),
  },

  ledgerSize: 40,

  streak: {
    /** Récompense du jour n de série. Le 7e et le 30e jour sont spéciaux. */
    reward: (day: number): Reward => {
      if (day % 30 === 0) return { coins: 300, eclats: 100, films: 3, seasonPoints: 100 };
      if (day % 7 === 0) return { coins: 120, eclats: 30, films: 2, seasonPoints: 50 };
      return { coins: 10 + Math.min(day, 6) * 5, seasonPoints: 10 };
    },
  },

  quests: {
    dailyCount: 3,
    weeklyCount: 3,
    freeRerollsPerDay: 1,
    rerollPrice: 30,
  },

  cards: {
    /** Évolution : nécessite un niveau de carte (base : max 20), multiplie les stats de base. */
    stageNames: ['Base', 'Éveillée', 'Ultime'],
    evolution: [
      { minLevel: 10, eclats: 60, coins: 250, statMultiplier: 1.12 },
      { minLevel: 20, eclats: 200, coins: 800, statMultiplier: 1.18 },
    ],
    /**
     * Fusion : 3 cartes de même rareté -> 1 carte de la rareté suivante.
     * Potes : la même personne. Inconnus : le même type (Chaos, Nocturne...).
     */
    fusion: {
      copies: 3,
      maxResult: 'legendaire' as Rarity,
      coins: r({ commune: 40, 'peu-commune': 80, rare: 200, epique: 500, legendaire: 0, mythique: 0 }),
      eclats: r({ commune: 0, 'peu-commune': 10, rare: 40, epique: 120, legendaire: 0, mythique: 0 }),
      /** Chance que le résultat devienne holo s'il ne l'était pas. */
      holoChance: 0.15,
    },
  },

  seasons: {
    /** Lundi 30 novembre 2026, 6h à Paris (5h UTC) : début de la saison 1. */
    epochUtc: Date.UTC(2026, 10, 30, 5, 0, 0),
    lengthDays: 42,
    pointsPerTier: 400,
    tiers: 40,
    themes: [
      { name: 'Nuits Blanches', boost: 'soiree', blurb: 'Les captures en mode soirée rapportent double.' },
      { name: 'Carnaval', boost: 'trade', blurb: 'Les échanges rapportent double.' },
      { name: 'Grand Tournoi', boost: 'battle', blurb: 'Les combats rapportent double.' },
      { name: 'Tous Différents', boost: 'newPerson', blurb: 'Les inconnus et les nouvelles têtes rapportent double.' },
    ],
    points: {
      capture: 10,
      newPerson: 10,
      stranger: 15,
      battlePlayed: 5,
      battleWon: 10,
      trade: 10,
      fusion: 20,
      evolution: 30,
      checkin: 5,
      external: {
        'bounty.won': 15,
        'vote.received': 5,
        'potedex.completed': 50,
        'collection.tier': 20,
        'goal.completed': 25,
        'minigame.played': 5,
        'quiz.perfect': 10,
        'bet.won': 5,
        'arena.perfect': 25,
        'tournament.won': 20,
      } as Record<string, number>,
    },
    themeBoost: 2,
  },

  idempotencyWindow: 300,
} as const;

export type SeasonBoost = (typeof ECONOMY.seasons.themes)[number]['boost'];
