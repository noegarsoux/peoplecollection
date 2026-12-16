/**
 * Types partagés de L'Arrière-salle (serveur et navigateur).
 *
 * Le module ne duplique aucune donnée de la base : il lit les cartes et les membres du groupe,
 * et range ce qui lui est propre sous les clés `mg:*` (voir README.md).
 */
import type { Ability, Card, CardType, RarityId, Stats } from "../../lib/game.ts";

export type { Card, CardType, RarityId, Stats };

// ---------------------------------------------------------------------------
// Cartes

/** Stat comparée dans les jeux. `pv` est la valeur affichée sur la carte (PV de combat). */
export type StatId = "pv" | "atk" | "def" | "vit" | "power";

/** Carte figée pour un combat : seulement ce dont le moteur et l'affichage ont besoin. */
export type FighterCard = {
  id: string;
  nickname: string;
  title: string;
  type: CardType;
  rarity: RarityId;
  holo: boolean;
  stats: Stats;
  xp: number;
  abilities: Ability[];
  /** Vraie carte du groupe à l'origine de cette copie (absent pour un bot). */
  sourceId?: string;
  bot?: boolean;
};

/** Une équipe engagée dans un combat d'exhibition, une manche d'Arène ou un tournoi. */
export type Side = {
  label: string;
  /** Joueur représenté par cette équipe, s'il y en a un. */
  uid?: string | null;
  cards: FighterCard[];
};

/** Carte telle que le navigateur la reçoit : la photo est une adresse, pas un chemin de stockage. */
export type PublicCard = Omit<Card, "photo"> & { photo: string | null };

// ---------------------------------------------------------------------------
// Quitte ou double (plus ou moins)

export type HlGuess = "plus" | "moins";

export type HlStep = {
  left: string;
  right: string;
  stat: StatId;
  leftValue: number;
  rightValue: number;
};

export type HlRun = {
  id: string;
  game: "hl";
  uid: string;
  gid: string;
  daily: boolean;
  dayKey: string;
  steps: HlStep[];
  /** Nombre de bons choix, donc aussi l'indice de l'étape en cours. */
  streak: number;
  status: "playing" | "lost" | "cashed" | "cleared";
  /** Instant où l'étape en cours a été montrée au joueur. */
  shownAt: number;
  startedAt: number;
  /** Jetons réellement versés à la fin (après plafond du jour). */
  paid: number;
  /** Classement au moment du départ : sert à afficher le score à aller chercher. */
  rivals?: BoardEntry[];
  outcome?: GameOutcome | null;
  /** Correction de la dernière étape jouée. */
  lastReveal?: HlView["reveal"];
};

/** Ce que le navigateur voit d'une partie : jamais la valeur cachée. */
export type HlView = {
  runId: string;
  daily: boolean;
  status: HlRun["status"];
  streak: number;
  pot: number;
  secured: number;
  nextValue: number;
  nextSafeAt: number;
  step: { index: number; left: string; right: string; stat: StatId; leftValue: number; deadline: number } | null;
  /** Dernière étape jouée, valeur cachée comprise. */
  reveal: { left: string; right: string; stat: StatId; leftValue: number; rightValue: number; guess: HlGuess | "temps"; correct: boolean } | null;
  outcome: GameOutcome | null;
  /** Le score à aller chercher : celui du joueur juste devant. */
  target: { username: string; score: number } | null;
};

// ---------------------------------------------------------------------------
// Quiz

export type QuizMode = "potes" | "robot";

export type QuizKind = "roast" | "titre" | "top" | "proprio" | "photographe" | "type" | "rarete" | "duel";

export type QuizOption = { id: string; label: string; cardId?: string };

export type QuizQuestion = {
  kind: QuizKind | "robot";
  prompt: string;
  /** Texte cité (roast, titre). */
  quote?: string;
  /** Cartes montrées avec la question. */
  cardIds?: string[];
  options: QuizOption[];
  answer: string;
  /** Portrait-robot : la carte à identifier et ses indices, dans l'ordre. */
  targetId?: string;
  clues?: QuizClue[];
};

export type QuizClue =
  | { kind: "signalement"; text: string }
  | { kind: "indices"; text: string }
  | { kind: "titre"; text: string }
  | { kind: "roast"; text: string }
  | { kind: "photo"; blur: number };

export type QuizRun = {
  id: string;
  game: "quiz";
  mode: QuizMode;
  uid: string;
  gid: string;
  dayKey: string;
  questions: QuizQuestion[];
  index: number;
  /** Portrait-robot : indices déjà révélés pour la question en cours. */
  cluesShown: number;
  score: number;
  correct: number;
  status: "playing" | "done";
  shownAt: number;
  startedAt: number;
  paid: number;
  outcome?: GameOutcome | null;
  /** Correction de la dernière question jouée. */
  lastReveal?: QuizView["reveal"];
};

export type QuizCluePublic = { kind: QuizClue["kind"]; text?: string; photo?: string; blur?: number };

export type QuizView = {
  runId: string;
  mode: QuizMode;
  status: QuizRun["status"];
  index: number;
  total: number;
  score: number;
  correct: number;
  question: {
    kind: QuizQuestion["kind"];
    prompt: string;
    quote?: string;
    cardIds?: string[];
    options: QuizOption[];
    deadline: number;
    clues?: QuizCluePublic[];
    cluesTotal?: number;
    /** Points en jeu si la réponse tombe maintenant. */
    worth: number;
  } | null;
  /** Correction de la dernière question. */
  reveal: { answer: string; choice: string | null; correct: boolean; points: number; cardId?: string } | null;
  outcome: GameOutcome | null;
};

// ---------------------------------------------------------------------------
// Paris

export type FightKind = "creneau" | "express" | "tournoi";

export type Fight = {
  id: string;
  gid: string;
  kind: FightKind;
  title: string;
  /** Accroche du speaker. */
  hook: string;
  sides: [Side, Side];
  /** Probabilité de victoire estimée du côté 0. */
  p: number;
  odds: [number, number];
  opensAt: number;
  closesAt: number;
  /** Instant à partir duquel le résultat peut être montré. */
  revealAt: number;
  status: "open" | "resolved";
  seed?: number;
  winner?: 0 | 1;
  resolvedAt?: number;
  /** Tous les paris gagnants ont été payés. */
  settled?: boolean;
  createdBy?: string;
  tournamentId?: string;
  matchId?: string;
};

export type Bet = { uid: string; side: 0 | 1; stake: number; odds: number; at: number; paid?: number };

export type FightView = {
  id: string;
  kind: FightKind;
  title: string;
  hook: string;
  sides: [Side, Side];
  odds: [number, number];
  opensAt: number;
  closesAt: number;
  revealAt: number;
  status: "open" | "closed" | "resolved";
  /** Présents seulement une fois le résultat public. */
  seed?: number;
  winner?: 0 | 1;
  /** Jetons misés de chaque côté et nombre de parieurs. */
  pool: [number, number];
  bettors: { uid: string; username: string; side: 0 | 1; stake: number }[];
  myBet: { side: 0 | 1; stake: number; odds: number; gain: number; paid?: number } | null;
  tournamentId?: string;
};

// ---------------------------------------------------------------------------
// Arène (draft solo)

export type ArenaFight = { opponent: Side; lineup: string[]; seed: number; won: boolean; at: number };

export type ArenaRun = {
  id: string;
  uid: string;
  gid: string;
  dayKey: string;
  fee: number;
  /** Cartes proposées à chaque tour de draft (identifiants de vraies cartes). */
  offers: string[][];
  picks: FighterCard[];
  status: "draft" | "combats" | "fini";
  wins: number;
  losses: number;
  opponent: Side | null;
  /** Le prochain adversaire est le fantôme de ce joueur. */
  ghostOf?: string | null;
  fights: ArenaFight[];
  seed: number;
  startedAt: number;
  paid: number;
  outcome?: GameOutcome | null;
};

/** Équipe d'un joueur sorti de l'Arène : elle revient hanter les suivants. */
export type Ghost = { uid: string; name: string; team: FighterCard[]; wins: number; at: number };

export type ArenaView = {
  runId: string;
  status: ArenaRun["status"];
  fee: number;
  round: number;
  rounds: number;
  offer: string[] | null;
  picks: FighterCard[];
  wins: number;
  losses: number;
  maxWins: number;
  maxLosses: number;
  opponent: Side | null;
  ghostOf: string | null;
  lastFight: ArenaFight | null;
  rewards: readonly number[];
  outcome: GameOutcome | null;
};

// ---------------------------------------------------------------------------
// Tournoi

export type TournamentMode = "loterie" | "draft" | "equipe";

export type Entrant = {
  id: string;
  uid: string | null;
  name: string;
  team: FighterCard[];
  /** Mode draft : cartes proposées à chaque tour, tant que le draft n'est pas fini. */
  offers?: string[][];
  joinedAt: number;
};

export type Match = {
  id: string;
  round: number;
  index: number;
  /** Indices dans `entrants`. */
  a: number;
  b: number;
  winner: 0 | 1;
  seed: number;
  opensAt: number;
  revealAt: number;
  fightId: string;
};

export type Tournament = {
  id: string;
  gid: string;
  name: string;
  size: 4 | 8;
  fee: number;
  mode: TournamentMode;
  hostId: string;
  status: "attente" | "draft" | "direct" | "annule";
  createdAt: number;
  draftEndsAt?: number;
  startedAt?: number;
  endsAt?: number;
  entrants: Entrant[];
  matches: Match[];
  pot: number;
  bonus: number;
  /** Cagnotte et annonce déjà traitées. */
  settled?: boolean;
  prizes?: { uid: string | null; name: string; rank: number; coins: number }[];
};

export type MatchView = {
  id: string;
  round: number;
  index: number;
  a: number | null;
  b: number | null;
  /** Connu seulement après la révélation. */
  winner: 0 | 1 | null;
  seed: number | null;
  opensAt: number;
  revealAt: number;
  fightId: string;
};

export type TournamentView = {
  id: string;
  name: string;
  size: 4 | 8;
  fee: number;
  mode: TournamentMode;
  hostId: string;
  hostName: string;
  status: "attente" | "draft" | "direct" | "fini" | "annule";
  createdAt: number;
  draftEndsAt: number | null;
  startedAt: number | null;
  endsAt: number | null;
  entrants: { id: string; uid: string | null; name: string; bot: boolean; team: FighterCard[]; ready: boolean }[];
  matches: MatchView[];
  pot: number;
  joined: boolean;
  /** Mon draft en cours (mode draft). */
  myDraft: { round: number; rounds: number; offer: string[] | null; picks: FighterCard[] } | null;
  prizes: { uid: string | null; name: string; rank: number; coins: number }[] | null;
  fights: FightView[];
};

// ---------------------------------------------------------------------------
// Récompenses, état de la salle

/** Bilan d'une partie terminée. */
export type GameOutcome = {
  /** Jetons gagnés par la partie avant plafond. */
  earned: number;
  /** Jetons réellement versés. */
  paid: number;
  /** Raison d'un versement réduit. */
  capped: boolean;
  /** Primes de la partie. `included` : déjà comptée dans `earned` (affichée pour information). */
  bonus: { label: string; coins: number; included?: boolean }[];
  /** Record battu : personnel ou du groupe. */
  record: "perso" | "groupe" | null;
  /** Case gagnée sur la carte de fidélité. */
  stamp: boolean;
  /** Carte de fidélité complétée par cette partie. */
  loyaltyCoins: number;
  /** Phrase du speaker pour cette fin de partie. */
  line?: string;
};

export type BoardEntry = { uid: string; username: string; score: number };

export type JournalEntry = {
  id: string;
  at: number;
  kind: string;
  text: string;
  /** Cartes citées : la ligne disparaît si l'une d'elles est retirée du jeu. */
  cards?: string[];
};

export type DuelGame = "pli" | "flash";

export type HubState = {
  now: number;
  me: { id: string; username: string; coins: number };
  members: { id: string; username: string }[];
  pool: { cards: number; people: number; enough: boolean; arena: boolean };
  day: {
    key: string;
    arcadeEarned: number;
    arcadeCap: number;
    stakes: number;
    stakeCap: number;
    arenaRuns: number;
    arenaFree: boolean;
    arenaMax: number;
    duelsRewarded: number;
    duelsRewardable: number;
  };
  daily: {
    played: boolean;
    myScore: number | null;
    board: BoardEntry[];
    /** Vainqueur de la veille, s'il y en a un. */
    yesterday: BoardEntry | null;
  };
  loyalty: { stamps: number; target: number; today: number; perDay: number; completed: number; coins: number };
  records: { hl: BoardEntry | null; myHl: number; potes: BoardEntry | null; robot: BoardEntry | null };
  fights: FightView[];
  arena: ArenaView | null;
  tournaments: TournamentView[];
  journal: JournalEntry[];
  prefs: { optOut: boolean };
};

export type BadgeState = {
  /** Parties gratuites ou primes encore à prendre aujourd'hui. */
  free: number;
  /** Un combat express ou une salle d'attente de tournoi est ouvert : il faut venir maintenant. */
  live: boolean;
};

export type Boards = {
  hl: BoardEntry[];
  potes: BoardEntry[];
  robot: BoardEntry[];
  arena: BoardEntry[];
  tournois: BoardEntry[];
  /** Gains nets aux paris sur la semaine de jeu. */
  paris: BoardEntry[];
  duels: { a: string; b: string; aName: string; bName: string; aWins: number; bWins: number; draws: number }[];
};
