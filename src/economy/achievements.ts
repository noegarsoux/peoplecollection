import { rarityOf } from '@/lib/game';
import type { CounterKey, PlayerProgress, Reward } from './types';

/**
 * Succès à paliers (bronze, argent, or, platine) calculés sur les compteurs à vie.
 * Les succès secrets ne sont révélés qu'une fois débloqués.
 */
export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  counter: CounterKey | 'level';
  tiers: readonly number[];
  secret?: boolean;
  /** Titre offert au dernier palier. */
  title?: string;
}

export const TIER_NAMES = ['', 'Bronze', 'Argent', 'Or', 'Platine'] as const;

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'collector', name: 'Collectionneur', description: 'Capture {n} cartes', counter: 'captures', tiers: [10, 50, 150, 500], title: 'Le Collectionneur' },
  { id: 'street', name: 'Chasseur de rue', description: 'Capture {n} inconnus', counter: 'strangersCaptured', tiers: [5, 30, 100, 400], title: 'Photographe de rue' },
  { id: 'social', name: 'Carnet d’adresses', description: 'Capture {n} potes différents', counter: 'uniquePeople', tiers: [3, 8, 15, 30], title: 'Connaît tout le monde' },
  { id: 'night_owl', name: 'Oiseau de nuit', description: 'Capture {n} cartes en mode soirée', counter: 'capturesSoiree', tiers: [5, 25, 100, 300], title: 'Roi·Reine de la nuit' },
  { id: 'fighter', name: 'Bagarreur', description: 'Gagne {n} combats', counter: 'battlesWon', tiers: [5, 30, 100, 300], title: 'Invaincu·e' },
  { id: 'streaker', name: 'Inarrêtable', description: 'Enchaîne {n} victoires', counter: 'bestWinStreak', tiers: [3, 5, 10, 20] },
  { id: 'trader', name: 'Marchand de potes', description: 'Fais {n} échanges', counter: 'trades', tiers: [3, 10, 30, 100], title: 'Le Marchand' },
  { id: 'alchemist', name: 'Alchimiste', description: 'Fusionne {n} fois', counter: 'fusions', tiers: [1, 5, 15, 40], title: 'Alchimiste' },
  { id: 'evolver', name: 'Éveilleur', description: 'Fais évoluer {n} cartes', counter: 'evolutions', tiers: [1, 5, 15, 40] },
  { id: 'star', name: 'Star de la soirée', description: 'Fais-toi capturer {n} fois', counter: 'timesCaptured', tiers: [3, 10, 30, 100], title: 'Célébrité locale' },
  { id: 'loyal', name: 'Fidèle', description: 'Passe {n} jours d’affilée dans le jeu', counter: 'bestLoginStreak', tiers: [7, 30, 100, 365], title: 'Fidèle au poste' },
  { id: 'questor', name: 'Aventurier', description: 'Termine {n} quêtes', counter: 'questsCompleted', tiers: [5, 30, 100, 365] },
  { id: 'epic_hunter', name: `Chasseur d’${rarityOf('epique').plural}`, description: `Obtiens {n} ${rarityOf('epique').plural}`, counter: 'epicsCaptured', tiers: [1, 5, 15, 40] },
  { id: 'legend_hunter', name: 'Chasseur de légendes', description: `Obtiens {n} ${rarityOf('legendaire').plural}`, counter: 'legendariesCaptured', tiers: [1, 3, 8, 20] },
  { id: 'shiny', name: 'Ça brille', description: 'Obtiens {n} cartes holo', counter: 'holosCaptured', tiers: [1, 5, 15, 40] },
  { id: 'level', name: 'Expérience', description: 'Atteins le niveau {n}', counter: 'level', tiers: [5, 15, 30, 60] },
  { id: 'bounty', name: 'Chasseur de primes', description: 'Gagne {n} primes', counter: 'bountiesWon', tiers: [1, 5, 15, 40], title: 'Chasseur·se de primes' },
  { id: 'funny', name: 'Boute-en-train', description: 'Reçois {n} votes « la plus drôle »', counter: 'funnyVotes', tiers: [3, 15, 50, 150], title: 'Clown officiel' },
  { id: 'curator', name: 'Conservateur', description: 'Atteins {n} paliers de collections partagées', counter: 'collectionTiers', tiers: [1, 5, 15, 40], title: 'Conservateur·rice du musée' },
  { id: 'team', name: 'Esprit d’équipe', description: 'Réussis {n} objectifs de groupe', counter: 'groupGoals', tiers: [1, 4, 12, 30] },
  { id: 'regular', name: 'Pilier de l’Arrière-salle', description: 'Termine {n} parties de mini-jeux', counter: 'minigamesPlayed', tiers: [5, 30, 100, 300], title: 'Pilier de la maison' },
  { id: 'bettor', name: 'Nez creux', description: 'Gagne {n} paris au Ring', counter: 'betsWon', tiers: [3, 15, 50, 150], title: 'Nez creux' },
  { id: 'profiler', name: 'Profileur', description: 'Réussis {n} sans-faute au quiz', counter: 'quizPerfects', tiers: [1, 5, 15, 40], title: 'Profileur·se' },
  { id: 'champion', name: 'Champion de salon', description: 'Gagne {n} tournois', counter: 'tournamentsWon', tiers: [1, 5, 15, 40], title: 'Champion·ne de salon' },
  // ---- secrets ----
  { id: 'mythic', name: '???', description: `Capture ${rarityOf('mythique').a}`, counter: 'mythicsCaptured', tiers: [1], secret: true, title: 'Élu·e des dieux' },
  { id: 'paparazzi', name: 'Paparazzi', description: 'Capture {n} personnes en une seule nuit', counter: 'bestNightCaptures', tiers: [5, 8], secret: true, title: 'Paparazzi' },
  { id: 'after', name: 'Fermeture des lumières', description: 'Capture quelqu’un entre 5h et 6h du matin', counter: 'capturesAfterHours', tiers: [1], secret: true, title: 'Dernier·e debout' },
  { id: 'narcissus', name: 'Narcisse', description: 'Capture-toi toi-même', counter: 'selfCaptures', tiers: [1], secret: true, title: 'Narcisse' },
  { id: 'obsessed', name: 'Obsession', description: 'Capture {n} fois la même personne', counter: 'maxCopiesOfOnePerson', tiers: [10], secret: true, title: 'Fan n°1' },
  { id: 'potedex', name: 'Potédex', description: 'Complète le Potédex du groupe', counter: 'potedexCompleted', tiers: [1], secret: true, title: 'Maître du Potédex' },
  { id: 'recycler', name: 'Écolo', description: 'Libère {n} cartes', counter: 'recycled', tiers: [10, 50], secret: true },
  { id: 'flawless', name: 'Intouchable', description: 'Termine une Arène sans perdre un seul combat', counter: 'arenaPerfects', tiers: [1], secret: true, title: 'Intouchable' },
];

export function achievementReward(def: AchievementDef, tier: number): Reward {
  const reward: Reward = { coins: [0, 20, 50, 120, 300][tier] ?? 300, eclats: [0, 10, 30, 80, 200][tier] ?? 200, xp: tier * 100, seasonPoints: tier * 25 };
  if (def.title && tier === def.tiers.length) reward.title = def.title;
  return reward;
}

export function counterValue(p: PlayerProgress, key: AchievementDef['counter']): number {
  return key === 'level' ? p.level : p.counters[key] ?? 0;
}

/** Paliers nouvellement atteints (sans les appliquer). */
export function newlyReached(p: PlayerProgress): { def: AchievementDef; tier: number }[] {
  const out: { def: AchievementDef; tier: number }[] = [];
  for (const def of ACHIEVEMENTS) {
    const value = counterValue(p, def.counter);
    const current = p.achievements[def.id] ?? 0;
    for (let t = current + 1; t <= def.tiers.length; t++) {
      if (value >= def.tiers[t - 1]) out.push({ def, tier: t });
      else break;
    }
  }
  return out;
}

export function describe(def: AchievementDef, tier: number): string {
  const n = def.tiers[Math.min(tier, def.tiers.length - 1)];
  return def.description.replace('{n}', String(n));
}
