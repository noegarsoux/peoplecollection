/**
 * Types du module économie & progression.
 *
 * Isolé du reste : il connaît les cartes via le contrat partagé (`@/lib/game`)
 * et ne stocke que ce qui lui est propre, sous les clés `eco:*`.
 * Les jetons restent dans `Member.coins` (base), les éclats vivent ici.
 */
import type { RarityId } from '@/lib/game';

export type Rarity = RarityId;
export type Currency = 'coins' | 'eclats';

/** Compteurs à vie d'un joueur dans un groupe : alimentent les succès. */
export type CounterKey =
  | 'captures'
  | 'capturesSoiree'
  | 'capturesAfterHours'
  | 'uniquePeople'
  | 'strangersCaptured'
  | 'selfCaptures'
  | 'timesCaptured'
  | 'battlesPlayed'
  | 'battlesWon'
  | 'winStreak'
  | 'bestWinStreak'
  | 'trades'
  | 'fusions'
  | 'evolutions'
  | 'recycled'
  | 'questsCompleted'
  | 'epicsCaptured'
  | 'legendariesCaptured'
  | 'mythicsCaptured'
  | 'holosCaptured'
  | 'maxCopiesOfOnePerson'
  | 'bestNightCaptures'
  | 'bestLoginStreak'
  | 'bountiesWon'
  | 'funnyVotes'
  | 'potedexCompleted'
  | 'collectionTiers'
  | 'groupGoals'
  | 'minigamesPlayed'
  | 'quizPerfects'
  | 'betsWon'
  | 'arenaPerfects'
  | 'tournamentsWon'
  | 'coinsEarned';

export interface LedgerEntry {
  at: number;
  currency: Currency;
  delta: number;
  reason: string;
}

export interface CaptureState {
  /** Journée de jeu (YYYY-MM-DD, coupure à 6h, heure de Paris). */
  dayKey: string;
  capturesToday: number;
  filmsBoughtToday: number;
  /** Pellicules bonus (achats, récompenses), utilisées quand la pellicule normale est vide. */
  bonusFilms: number;
  /** Captures depuis la dernière épique+ / légendaire+ (garanties anti-malchance). */
  pity: { sinceEpic: number; sinceLegendary: number };
  /** personKey -> dernier timestamp de capture. */
  lastCaptureOf: Record<string, number>;
  /** Copies capturées par personne sur la semaine de jeu en cours. */
  week: { key: string; perPerson: Record<string, number> };
  /** Captures de la nuit en cours. */
  night: { key: string; count: number };
}

export type QuestKind = 'daily' | 'weekly';

export interface QuestInstance {
  id: string;
  templateId: string;
  kind: QuestKind;
  target: number;
  progress: number;
  claimed: boolean;
  reward: Reward;
}

export interface QuestState {
  dayKey: string;
  weekKey: string;
  daily: QuestInstance[];
  weekly: QuestInstance[];
  rerollsToday: number;
}

export interface StreakState {
  current: number;
  best: number;
  lastDayKey: string | null;
}

export interface SeasonState {
  id: number;
  points: number;
  claimedTiers: number[];
}

export interface SeasonArchive {
  id: number;
  points: number;
  tier: number;
}

export interface PlayerProgress {
  schema: 1;
  groupId: string;
  playerId: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  xp: number;
  level: number;
  eclats: number;
  ledger: LedgerEntry[];
  counters: Partial<Record<CounterKey, number>>;
  /** personKey -> nombre de copies capturées à vie. */
  people: Record<string, number>;
  captures: CaptureState;
  quests: QuestState;
  streak: StreakState;
  /** succès -> palier atteint (1 = bronze, 2 = argent, 3 = or, 4 = platine). */
  achievements: Record<string, number>;
  season: SeasonState;
  seasonHistory: SeasonArchive[];
  titles: string[];
  activeTitle: string | null;
  /** Jetons gagnés via l'économie, pas encore versés dans Member.coins. */
  pendingCoins: number;
  processedEventIds: string[];
}

export interface Reward {
  xp?: number;
  coins?: number;
  eclats?: number;
  films?: number;
  seasonPoints?: number;
  title?: string;
  /** Identifiant cosmétique (cadre, dos de carte...) pour le module design. */
  cosmetic?: string;
}

/** Événements que les autres modules envoient à l'économie. */
export type GameEvent =
  | {
      type: 'card.captured';
      id: string;
      at: number;
      cardId: string;
      /** null pour un·e inconnu·e. */
      personKey: string | null;
      rarity: Rarity;
      holo?: boolean;
      /** Le joueur s'est pris lui-même en photo. */
      isSelf?: boolean;
    }
  | { type: 'player.captured'; id: string; at: number; byPlayerId: string }
  | { type: 'battle.finished'; id: string; at: number; won: boolean; pvp: boolean }
  | { type: 'trade.completed'; id: string; at: number }
  | { type: 'card.fused'; id: string; at: number; cardId: string; newRarity: Rarity }
  | { type: 'card.evolved'; id: string; at: number; cardId: string; newStage: number }
  | { type: 'card.recycled'; id: string; at: number; cardId: string; rarity: Rarity }
  | { type: 'player.checkin'; id: string; at: number }
  /** Événements des autres modules : chasse, collections, mini-jeux. */
  | { type: 'external'; id: string; at: number; kind: ExternalKind };

export type ExternalKind =
  | 'bounty.won'
  | 'vote.received'
  | 'potedex.completed'
  | 'collection.tier'
  | 'goal.completed'
  /** Mini-jeux (src/minigames). Déjà plafonnés par joueur et par journée de jeu avant d'arriver ici. */
  | 'minigame.played'
  | 'quiz.perfect'
  | 'bet.won'
  | 'arena.perfect'
  | 'tournament.won';

export type Notification =
  | { kind: 'level_up'; level: number; reward: Reward }
  | { kind: 'quest_completed'; questId: string; label: string }
  | { kind: 'achievement'; achievementId: string; name: string; tier: number; reward: Reward }
  | { kind: 'season_tier'; tier: number }
  | { kind: 'streak'; days: number; reward: Reward }
  | { kind: 'pity'; from: Rarity; to: Rarity }
  | { kind: 'scarcity'; from: Rarity; to: Rarity }
  | { kind: 'new_season'; seasonId: number; name: string; previousTier: number }
  | { kind: 'soiree'; multiplier: number };

export interface EngineResult {
  profile: PlayerProgress;
  notifications: Notification[];
  /** true si l'événement avait déjà été traité (idempotence). */
  duplicate: boolean;
}
