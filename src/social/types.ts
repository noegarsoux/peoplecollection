/**
 * Module social : classements, réactions et commentaires sur le fil, marché
 * d'échanges et contre-offres, mode soirée, consentement et vie privée.
 *
 * Il s'appuie sur les données de la base (groupes, membres, cartes, échanges,
 * fil) sans les dupliquer. Les types `Base*` reflètent ce que stocke
 * app/api/[...path]/route.ts (voir README.md à la racine).
 */
import type { Card, RarityId } from "@/lib/game";

export type { Card, RarityId };

// ---------------------------------------------------------------------------
// Miroir des données de la base
// ---------------------------------------------------------------------------

export type BaseUser = { id: string; username: string; passHash?: string; createdAt: number };
export type BaseGroup = { id: string; name: string; code: string; ownerId: string; createdAt: number };
export type BaseMember = {
  userId: string;
  coins: number;
  elo: number;
  films: number;
  filmsAt: number;
  lastDaily: string;
  team: string[];
  wins: number;
  losses: number;
  captures: number;
  trades: number;
  joinedAt: number;
};
export type BaseFeedEvent = { id: string; at: number; kind: string; text: string; cardId?: string };
export type BaseTrade = {
  id: string;
  from: string;
  to: string;
  give: string[];
  take: string[];
  coinsGive: number;
  coinsTake: number;
  message: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "failed";
  createdAt: number;
  resolvedAt?: number;
  /** Ajout du module social : échange né d'une contre-offre ou d'une annonce du marché. */
  counterOf?: string;
  listingId?: string;
};
export type BaseBattle = { id: string; at: number; a: string; b: string; winner: 0 | 1; delta: number };

/** Utilisateur connecté. */
export type Viewer = { id: string; username: string };

// ---------------------------------------------------------------------------
// Fil : réactions et commentaires
// ---------------------------------------------------------------------------

export const REACTIONS = ["🔥", "😂", "😱", "👑", "💀", "🫶"] as const;
export type Reaction = (typeof REACTIONS)[number];

export type FeedComment = { id: string; userId: string; username: string; text: string; at: number };

export type FeedItem = BaseFeedEvent & {
  reactions: { emoji: Reaction; count: number; mine: boolean }[];
  comments: FeedComment[];
};

// ---------------------------------------------------------------------------
// Classements
// ---------------------------------------------------------------------------

export type LeaderboardMetric = "collection" | "size" | "rare" | "captures" | "trades" | "elo" | "star" | "party";
export type LeaderboardPeriod = "all" | "week";

export type LeaderboardEntry = { rank: number; userId: string; username: string; score: number; detail?: string };

export type Leaderboard = {
  metric: LeaderboardMetric;
  period: LeaderboardPeriod;
  title: string;
  unit: string;
  entries: LeaderboardEntry[];
  /** Le rang de la personne connectée, même hors du top. */
  me?: LeaderboardEntry | null;
};

// ---------------------------------------------------------------------------
// Marché
// ---------------------------------------------------------------------------

export type Listing = {
  id: string;
  groupId: string;
  sellerId: string;
  cardId: string;
  /** Ce que le vendeur aimerait recevoir : texte libre + filtres facultatifs. */
  wish: string;
  minRarity?: RarityId | null;
  wantCoins?: number | null;
  createdAt: number;
  expiresAt: number;
  status: "open" | "closed";
};

// ---------------------------------------------------------------------------
// Mode soirée
// ---------------------------------------------------------------------------

export type ChallengeKind =
  | "capture_count" // capturer N cartes pendant la soirée
  | "capture_rarity" // capturer une carte de rareté >= X
  | "capture_distinct" // capturer N personnes différentes
  | "trade_count" // conclure N échanges
  | "get_captured" // être photographié·e N fois
  | "battle_wins" // gagner N combats
  | "holo" // capturer une carte holo
  | "flash"; // défi libre lancé par l'hôte, validé à la main

export type Challenge = {
  id: string;
  kind: ChallengeKind;
  title: string;
  description: string;
  target: number;
  minRarity?: RarityId | null;
  points: number;
  /** Bonus pour le ou la première à réussir. */
  firstBonus: number;
  createdAt: number;
  /** Défis flash : fin automatique. */
  endsAt?: number | null;
  /** Défis flash : propositions en attente (une carte capturée pendant la soirée comme preuve). */
  submissions?: { userId: string; cardId: string; at: number }[];
  /** Défis flash : gagnant·es validé·es par l'hôte, dans l'ordre. */
  approved?: string[];
};

export type PartyStatus = "scheduled" | "live" | "ended";

export type Party = {
  id: string;
  groupId: string;
  name: string;
  theme: string;
  hostId: string;
  code: string;
  startsAt: number;
  endsAt: number;
  endedAt?: number | null;
  createdAt: number;
  /** Nombre d'exemplaires numérotés de l'édition limitée. */
  editionSize: number;
  /** Pellicule rechargée à bloc à l'arrivée de chaque invité·e. */
  refillFilms: boolean;
  /** Annonce « la soirée commence » déjà publiée dans le fil. */
  announced?: boolean;
  challenges: Challenge[];
  awards?: PartyAward[] | null;
};

export type CardEdition = {
  partyId: string;
  partyName: string;
  number: number;
  total: number;
  /** Premier et dernier exemplaire : finition or. */
  gold: boolean;
};

export type PartyAward = {
  key: "mvp" | "paparazzi" | "star" | "trader" | "gladiateur" | "chanceux";
  title: string;
  emoji: string;
  userId: string;
  username: string;
  value: number;
  unit: string;
};

export type PartyProgress = {
  captures: number;
  distinct: number;
  bestRarity: RarityId | null;
  holo: number;
  trades: number;
  gotCaptured: number;
  battleWins: number;
};

export type ChallengeStatus = Challenge & {
  /** Pour la personne connectée. */
  progress: number;
  done: boolean;
  winners: { userId: string; username: string; at: number }[];
};

export type PartyMoment = { at: number; text: string; emoji: string };

export type PartyState = {
  party: Party & { status: PartyStatus };
  group: { id: string; name: string };
  isHost: boolean;
  attending: boolean;
  attendees: { userId: string; username: string }[];
  minted: number;
  scoreboard: LeaderboardEntry[];
  challenges: ChallengeStatus[];
  me: { points: number; progress: PartyProgress } | null;
  moments: PartyMoment[];
  /** Cartes de l'édition limitée, des plus récentes aux plus anciennes. */
  drops: { cardId: string; nickname: string; title: string; rarity: RarityId; holo: boolean; ownerName: string; edition: CardEdition; photo: string | null }[];
  now: number;
};

// ---------------------------------------------------------------------------
// Vie privée
// ---------------------------------------------------------------------------

export type PrivacySettings = {
  /** auto : mes cartes apparaissent tout de suite. ask : je valide chaque carte où je suis tagué·e. */
  consentMode: "auto" | "ask";
  /** Refuser toute nouvelle carte où je suis tagué·e. */
  blockCapture: boolean;
  /** Apparaître dans le classement « Star du groupe ». */
  showInStarBoard: boolean;
};

export const DEFAULT_PRIVACY: PrivacySettings = { consentMode: "auto", blockCapture: false, showInStarBoard: true };

export type Claim = { token: string; groupId: string; cardId: string; createdBy: string; createdAt: number };
