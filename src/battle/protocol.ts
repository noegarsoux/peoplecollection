/**
 * Contrat entre le serveur de combat (src/battle/server) et l'interface (src/battle/ui).
 * Routes : app/api/baston/[...path]/route.ts
 */
import type { Action, BattleEvent, BattleState, SideId } from './types';

export type MatchMode =
  /** Contre une équipe de bots, pilotée par l'IA. */
  | 'bot'
  /** Défi fantôme : contre l'équipe de défense d'un pote, pilotée par l'IA. Classé. */
  | 'ghost'
  /** Duel entre deux joueurs, tours simultanés. Classé. */
  | 'duel';

/** Rythme d'un duel : en direct (45 s par tour) ou par correspondance (24 h par tour). */
export type Pace = 'live' | 'slow';
export const TURN_SECONDS: Record<Pace, number> = { live: 45, slow: 24 * 3600 };

export type Difficulty = 'facile' | 'moyen' | 'dur';

export type MatchStatus = 'pending' | 'active' | 'over' | 'declined' | 'expired';

export interface MatchResult {
  winner: SideId | 'draw';
  reason: 'ko' | 'forfeit' | 'timeout';
  /** Variation de points de classement du camp a (b reçoit l'opposé). 0 si non classé. */
  eloDelta: number;
  /** Pièces gagnées par camp. */
  coins: Record<SideId, number>;
  /** XP gagnée par chaque carte du camp. */
  xp: Record<SideId, number>;
  turns: number;
}

/** Ce que le serveur renvoie à un joueur pour un match. */
export interface MatchView {
  id: string;
  groupId: string;
  mode: MatchMode;
  pace: Pace | null;
  status: MatchStatus;
  /** Ton camp dans `state`. */
  you: SideId;
  players: Record<SideId, { userId: string; name: string }>;
  /** null tant que le défi n'est pas accepté. */
  state: BattleState | null;
  /** Événements à partir de l'index `since` demandé. */
  events: BattleEvent[];
  /** Nombre total d'événements du match (prochain `since`). */
  eventCount: number;
  youSubmitted: boolean;
  foeSubmitted: boolean;
  /** Échéance du tour (ms epoch) ; passé ce délai le pilote automatique joue. */
  deadline: number | null;
  serverNow: number;
  result: MatchResult | null;
  createdAt: number;
}

/** Résumé pour les listes (défis reçus, matchs en cours, historique). */
export interface MatchSummary {
  id: string;
  mode: MatchMode;
  pace: Pace | null;
  status: MatchStatus;
  you: SideId;
  foeName: string;
  yourTurn: boolean;
  turn: number;
  result: MatchResult | null;
  updatedAt: number;
}

export interface CreateRequest {
  groupId: string;
  mode: MatchMode;
  /** userId de l'adversaire (ghost, duel) ou niveau de bot ("facile" | "moyen" | "dur"). */
  opponent: string;
  cardIds: string[];
  pace?: Pace;
}
export interface AcceptRequest { matchId: string; cardIds: string[] }
export interface DeclineRequest { matchId: string }
export interface ActRequest { matchId: string; action: Action; /** Tour auquel l'action s'applique (anti double envoi). */ turn: number; since?: number }
export interface ForfeitRequest { matchId: string }

export interface ListResponse {
  /** Défis reçus en attente de ta réponse. */
  incoming: MatchSummary[];
  /** Défis envoyés et matchs en cours. */
  active: MatchSummary[];
  history: MatchSummary[];
}

/*
 * Routes (toutes sous /api/baston/, JSON, erreurs { error: string } avec un statut HTTP) :
 *   POST create   CreateRequest  -> { match: MatchView }
 *   POST accept   AcceptRequest  -> { match: MatchView }
 *   POST decline  DeclineRequest -> { ok: true }
 *   POST act      ActRequest     -> { match: MatchView }   (events depuis `since`)
 *   POST forfeit  ForfeitRequest -> { match: MatchView }
 *   GET  match?id=…&since=…      -> { match: MatchView }
 *   GET  list?groupId=…          -> ListResponse
 */

// ---------------------------------------------------------------------------
// Pilote : la même arène joue un combat local (contre l'IA) ou distant (serveur).

export interface DriverSnapshot {
  /** État officiel après les événements. */
  state: BattleState;
  /** Nouveaux événements depuis le dernier instantané (à animer). */
  events: BattleEvent[];
  /** Tu as joué, on attend l'adversaire. */
  waitingForFoe: boolean;
  foeSubmitted: boolean;
  deadline: number | null;
  result: MatchResult | null;
}

export interface BattleDriver {
  you: SideId;
  /** Appelle `cb` tout de suite avec l'état courant (events = journal complet), puis à chaque nouveauté. */
  subscribe(cb: (snap: DriverSnapshot) => void): () => void;
  act(action: Action): Promise<void>;
  forfeit(): Promise<void>;
  dispose(): void;
}
