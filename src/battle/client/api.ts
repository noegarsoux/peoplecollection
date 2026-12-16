/**
 * Client HTTP des routes /api/baston/… (voir ../protocol.ts).
 * Chaque fonction lève une Error portant le message du serveur en cas d'échec.
 */
import type {
  AcceptRequest,
  ActRequest,
  CreateRequest,
  DeclineRequest,
  ForfeitRequest,
  ListResponse,
  MatchView,
} from '../protocol';

const BASE = '/api/baston';

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Connexion impossible, vérifie ton réseau.');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) {
    const err = new Error(data?.error || `Erreur serveur (${res.status}).`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export const createMatch = (req: CreateRequest) => call<{ match: MatchView }>('POST', 'create', req).then((r) => r.match);
export const acceptMatch = (req: AcceptRequest) => call<{ match: MatchView }>('POST', 'accept', req).then((r) => r.match);
export const declineMatch = (req: DeclineRequest) => call<{ ok: true }>('POST', 'decline', req);
export const actMatch = (req: ActRequest) => call<{ match: MatchView }>('POST', 'act', req).then((r) => r.match);
export const forfeitMatch = (req: ForfeitRequest) => call<{ match: MatchView }>('POST', 'forfeit', req).then((r) => r.match);

export function getMatch(id: string, since = 0): Promise<MatchView> {
  const q = new URLSearchParams({ id, since: String(since) });
  return call<{ match: MatchView }>('GET', `match?${q}`).then((r) => r.match);
}

export function listMatches(groupId: string): Promise<ListResponse> {
  return call<ListResponse>('GET', `list?${new URLSearchParams({ groupId })}`);
}
