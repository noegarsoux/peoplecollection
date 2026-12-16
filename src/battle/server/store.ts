/**
 * Stockage des matchs Baston : forme stockée, clés Redis, verrou, erreurs HTTP.
 * Indépendant de Next : le client Redis est passé en paramètre (testable avec un faux Redis).
 */
import type { Card } from '../../../lib/game';
import type { Difficulty, MatchMode, MatchResult, MatchStatus, Pace } from '../protocol';
import type { Action, BattleEvent, BattleSetup, BattleState, SideId } from '../types';

/** Le sous-ensemble d'@upstash/redis utilisé par le service. */
export interface RedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts?: { nx?: boolean; px?: number; ex?: number }): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  hget<T = unknown>(key: string, field: string): Promise<T | null>;
  hset(key: string, values: Record<string, unknown>): Promise<number>;
  hgetall<T extends Record<string, unknown> = Record<string, unknown>>(key: string): Promise<T | null>;
  mget<T extends unknown[] = unknown[]>(...keys: string[]): Promise<T>;
  zrange<T extends unknown[] = string[]>(key: string, start: number, stop: number): Promise<T>;
  lpush(key: string, ...values: unknown[]): Promise<number>;
  ltrim(key: string, start: number, stop: number): Promise<unknown>;
  lrange<T = unknown>(key: string, start: number, stop: number): Promise<T[]>;
  lrem(key: string, count: number, value: unknown): Promise<number>;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

/** Options injectables (tests) : horloge et hasard. */
export interface ServiceOptions {
  now?: number;
  random?: () => number;
}

// ---------------------------------------------------------------------------
// Formes de la base (recopiées de app/api/[...path]/route.ts et lib/db.ts)

export type Member = {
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
export type User = { id: string; username: string };
export type FeedEvent = { id: string; at: number; kind: string; text: string; cardId?: string };
export type { Card };

export const K = {
  user: (id: string) => `user:${id}`,
  members: (gid: string) => `group:${gid}:members`,
  cards: (gid: string) => `group:${gid}:cards`,
  card: (cid: string) => `card:${cid}`,
  feed: (gid: string) => `group:${gid}:feed`,
  match: (id: string) => `baston:match:${id}`,
  lock: (id: string) => `baston:lock:${id}`,
  done: (id: string) => `baston:done:${id}`,
  userMatches: (uid: string, gid: string) => `baston:user:${uid}:${gid}:matches`,
  history: (gid: string) => `baston:group:${gid}:history`,
};

export const MATCH_TTL_S = 7 * 24 * 3600;
export const PENDING_MS = 24 * 3600 * 1000;
export const USER_LIST_MAX = 40;
export const HISTORY_MAX = 100;

export const newId = (prefix = '', now = Date.now()) => prefix + now.toString(36) + Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------------------
// Match stocké

export type Step = Partial<Record<SideId, Action>>;

export interface StoredMatch {
  id: string;
  groupId: string;
  mode: MatchMode;
  pace: Pace | null;
  status: MatchStatus;
  /** Niveau du bot (mode bot). */
  difficulty: Difficulty | null;
  players: Record<SideId, { userId: string; name: string }>;
  /** Cartes choisies par chaque camp (le camp b d'un duel est vide tant qu'il n'a pas accepté). */
  cardIds: Record<SideId, string[]>;
  seed: number;
  setup: BattleSetup | null;
  state: BattleState | null;
  /** Journal complet. */
  events: BattleEvent[];
  /** Pas joués (actions de chaque camp), pour rejouer le combat. */
  steps: Step[];
  /** Actions envoyées pour le pas en cours (duel), jamais exposées à l'adversaire. */
  pending: Step;
  /** Échéance : du tour (duel actif) ou de l'acceptation (défi en attente). */
  deadline: number | null;
  result: MatchResult | null;
  finalized: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Entrée de l'historique du groupe. */
export interface HistoryEntry {
  id: string;
  mode: MatchMode;
  pace: Pace | null;
  players: Record<SideId, { userId: string; name: string }>;
  result: MatchResult;
  endedAt: number;
}

export async function loadMatch(db: RedisLike, id: string): Promise<StoredMatch> {
  if (!id || typeof id !== 'string') fail(400, 'Match manquant.');
  const m = await db.get<StoredMatch>(K.match(id));
  if (!m) fail(404, 'Match introuvable (ou expiré).');
  return m!;
}

export async function saveMatch(db: RedisLike, m: StoredMatch): Promise<void> {
  await db.set(K.match(m.id), m, { ex: MATCH_TTL_S });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Exécute `fn` sous le verrou du match (set nx px 5000, quelques réessais). */
export async function withLock<T>(db: RedisLike, id: string, fn: () => Promise<T>): Promise<T> {
  const key = K.lock(id);
  const token = 't' + Math.random().toString(36).slice(2);
  let got = false;
  for (let i = 0; i < 25 && !got; i++) {
    got = !!(await db.set(key, token, { nx: true, px: 5000 }));
    if (!got) await sleep(40 + i * 20);
  }
  if (!got) fail(409, 'Le match est occupé, réessaie dans un instant.');
  try {
    return await fn();
  } finally {
    // On ne libère que notre propre verrou (il a pu expirer entre-temps).
    if ((await db.get<string>(key)) === token) await db.del(key);
  }
}
