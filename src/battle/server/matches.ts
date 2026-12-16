/**
 * Service des matchs Baston (bot, fantôme, duel). Indépendant de Next : chaque fonction
 * reçoit le client Redis, l'utilisateur courant et la requête, et renvoie les formes de
 * ../protocol.ts. Les erreurs sont des HttpError (messages en français).
 */
import { BOT_LEVELS, botTeam } from '../../../lib/game';
import { toBattleCard } from '../adapter';
import { chooseAction } from '../ai';
import { createBattle, isLegal, resolve } from '../engine';
import {
  type AcceptRequest,
  type ActRequest,
  type CreateRequest,
  type DeclineRequest,
  type Difficulty,
  type ForfeitRequest,
  type ListResponse,
  type MatchSummary,
  type MatchView,
  type Pace,
  TURN_SECONDS,
} from '../protocol';
import { hashString } from '../rng';
import type { Action, BattleCardInput, SideId } from '../types';
import { emitChallenge } from '../bridges';
import { finalizeMatch } from './finalize';
import {
  type Card,
  type Member,
  type RedisLike,
  type ServiceOptions,
  type Step,
  type StoredMatch,
  type User,
  K,
  PENDING_MS,
  USER_LIST_MAX,
  fail,
  loadMatch,
  newId,
  saveMatch,
  withLock,
} from './store';

export { HttpError } from './store';
export type { RedisLike, ServiceOptions, StoredMatch } from './store';

const DIFFICULTIES: Difficulty[] = ['facile', 'moyen', 'dur'];
const other = (s: SideId): SideId => (s === 'a' ? 'b' : 'a');
const nowOf = (o?: ServiceOptions) => o?.now ?? Date.now();
const seedOf = (o?: ServiceOptions) => Math.floor((o?.random ?? Math.random)() * 2 ** 31);

// ---------------------------------------------------------------------------
// Aides base de données

async function requireMember(db: RedisLike, gid: string, uid: string): Promise<Member> {
  if (!gid || typeof gid !== 'string') fail(400, 'Groupe manquant.');
  const m = await db.hget<Member>(K.members(gid), uid);
  if (!m) fail(403, 'Tu ne fais pas partie de ce groupe.');
  return m!;
}

async function username(db: RedisLike, uid: string): Promise<string> {
  const u = await db.get<User>(K.user(uid));
  return u?.username ?? 'Joueur';
}

/** Vraie carte → entrée du moteur (photo servie par la route privée de la base). */
function cardInput(c: Card): BattleCardInput {
  const photo = c.photo ? (c.reported ? 'hidden' : `/api/photo/${c.id}?g=${c.groupId}`) : null;
  return toBattleCard({ ...c, photo, partyId: (c as Card & { partyId?: string }).partyId });
}

/** Vérifie et charge 1 à 3 cartes distinctes appartenant à `uid` dans le groupe. */
async function ownedCards(db: RedisLike, gid: string, uid: string, raw: unknown): Promise<Card[]> {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 3) fail(400, 'Choisis de 1 à 3 cartes pour ton équipe.');
  const ids = (raw as unknown[]).map(String);
  if (new Set(ids).size !== ids.length) fail(400, 'Une même carte ne peut pas figurer deux fois dans ton équipe.');
  const cards = await db.mget<(Card | null)[]>(...ids.map(K.card));
  for (const c of cards) {
    if (!c || c.groupId !== gid) fail(404, 'Carte introuvable.');
    if (c!.ownerId !== uid) fail(403, 'Tu ne peux combattre qu’avec tes cartes.');
  }
  return cards as Card[];
}

/** Équipe de défense d'un membre : son équipe enregistrée, sinon ses 3 meilleures cartes. */
async function defenseTeam(db: RedisLike, gid: string, member: Member): Promise<Card[]> {
  const ids = await db.zrange<string[]>(K.cards(gid), 0, -1);
  const all = ids.length ? ((await db.mget<(Card | null)[]>(...ids.map(K.card))).filter(Boolean) as Card[]) : [];
  const mine = all.filter((c) => c.ownerId === member.userId && c.groupId === gid);
  let team = (member.team ?? []).map((id) => mine.find((c) => c.id === id)).filter(Boolean) as Card[];
  if (!team.length) team = [...mine].sort((a, b) => b.stats.atk + b.stats.pv - (a.stats.atk + a.stats.pv)).slice(0, 3);
  return team.slice(0, 3);
}

async function indexForUser(db: RedisLike, uid: string, gid: string, id: string) {
  const key = K.userMatches(uid, gid);
  await db.lrem(key, 0, id);
  await db.lpush(key, id);
  await db.ltrim(key, 0, USER_LIST_MAX - 1);
}

// ---------------------------------------------------------------------------
// Logique de match (pure, sur l'objet stocké)

function sideOf(m: StoredMatch, uid: string): SideId | null {
  if (m.players.a.userId === uid) return 'a';
  if (m.players.b.userId === uid) return 'b';
  return null;
}

function requireSide(m: StoredMatch, uid: string): SideId {
  const s = sideOf(m, uid);
  if (!s) fail(403, 'Ce match ne te concerne pas.');
  return s!;
}

function aiAction(m: StoredMatch, side: SideId, difficulty: Difficulty): Action {
  return chooseAction(m.state!, side, difficulty, hashString(`${m.seed}:${m.steps.length}:${side}`));
}

/** Joue un pas : résout, journalise, prépare l'échéance suivante. */
function applyStep(m: StoredMatch, step: Step, now: number) {
  const { state, events } = resolve(m.state!, step);
  m.state = state;
  m.events.push(...events);
  m.steps.push(step);
  m.pending = {};
  m.updatedAt = now;
  if (state.phase === 'over') {
    m.status = 'over';
    m.deadline = null;
  } else if (m.mode === 'duel') {
    m.deadline = now + TURN_SECONDS[m.pace ?? 'live'] * 1000;
  }
}

/** Bot / fantôme : l'IA joue seule tant que le joueur n'est pas attendu (remplacements). */
function driveAi(m: StoredMatch, now: number) {
  const diff: Difficulty = m.mode === 'bot' ? (m.difficulty ?? 'moyen') : 'dur';
  while (m.state!.phase !== 'over' && !m.state!.awaiting.a && m.state!.awaiting.b) {
    applyStep(m, { b: aiAction(m, 'b', diff) }, now);
  }
}

/** Duel : si l'échéance est passée, le pilote automatique joue pour les camps en retard (un seul pas). */
function autopilot(m: StoredMatch, now: number): boolean {
  if (m.mode !== 'duel' || m.status !== 'active' || !m.state || m.deadline == null || now < m.deadline) return false;
  const step: Step = { ...m.pending };
  for (const side of ['a', 'b'] as SideId[]) {
    if (m.state.awaiting[side] && !step[side]) step[side] = aiAction(m, side, 'moyen');
  }
  applyStep(m, step, now);
  return true;
}

/** Entretien à la lecture : expiration des défis, pilote automatique. */
function maintain(m: StoredMatch, now: number): boolean {
  if (m.status === 'pending' && now >= m.createdAt + PENDING_MS) {
    m.status = 'expired';
    m.deadline = null;
    m.updatedAt = now;
    return true;
  }
  return autopilot(m, now);
}

function needsMaintenance(m: StoredMatch, now: number): boolean {
  if (m.status === 'pending') return now >= m.createdAt + PENDING_MS;
  if (m.status === 'active' && m.mode === 'duel') return m.deadline != null && now >= m.deadline;
  return m.status === 'over' && !m.finalized;
}

/**
 * Charge le match sous verrou, applique `fn`, règle la fin de match et sauvegarde si quelque chose
 * a changé (même si `fn` échoue après une modification), puis construit la réponse avec `render`.
 */
async function mutate<T>(
  db: RedisLike,
  id: string,
  now: number,
  fn: (m: StoredMatch) => Promise<void> | void,
  render: (m: StoredMatch) => T,
): Promise<T> {
  return withLock(db, id, async () => {
    const m = await loadMatch(db, id);
    const before = JSON.stringify(m);
    try {
      await fn(m);
    } finally {
      if (m.state?.phase === 'over' && !m.finalized) await finalizeMatch(db, m, now);
      if (JSON.stringify(m) !== before) await saveMatch(db, m);
    }
    return render(m);
  });
}

// ---------------------------------------------------------------------------
// Vues

export function toView(m: StoredMatch, uid: string, since = 0, now = Date.now()): MatchView {
  const you = sideOf(m, uid) ?? 'a';
  const from = Math.max(0, Math.min(m.events.length, Math.floor(Number(since) || 0)));
  return {
    id: m.id,
    groupId: m.groupId,
    mode: m.mode,
    pace: m.pace,
    status: m.status,
    you,
    players: m.players,
    // L'aléa n'est jamais exposé : il permettrait de prédire les coups critiques et esquives.
    state: m.state ? { ...m.state, rng: 0, seed: 0 } : null,
    events: m.events.slice(from),
    eventCount: m.events.length,
    youSubmitted: !!m.pending[you],
    foeSubmitted: !!m.pending[other(you)],
    deadline: m.deadline,
    serverNow: now,
    result: m.result,
    createdAt: m.createdAt,
  };
}

export function toSummary(m: StoredMatch, uid: string): MatchSummary {
  const you = sideOf(m, uid) ?? 'a';
  let yourTurn = false;
  if (m.status === 'pending') yourTurn = you === 'b';
  else if (m.status === 'active' && m.state) {
    const actsHere = m.mode === 'duel' || you === 'a';
    yourTurn = actsHere && m.state.awaiting[you] && !m.pending[you];
  }
  return {
    id: m.id,
    mode: m.mode,
    pace: m.pace,
    status: m.status,
    you,
    foeName: m.players[other(you)].name,
    yourTurn,
    turn: m.state?.turn ?? 0,
    result: m.result,
    updatedAt: m.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// Service

export async function createMatch(
  db: RedisLike,
  userId: string,
  req: CreateRequest,
  opts?: ServiceOptions,
): Promise<{ match: MatchView }> {
  const now = nowOf(opts);
  const gid = String(req?.groupId ?? '');
  await requireMember(db, gid, userId);
  const mode = req?.mode;
  if (mode !== 'bot' && mode !== 'ghost' && mode !== 'duel') fail(400, 'Mode de combat inconnu.');
  const opponent = String(req.opponent ?? '');
  const mine = await ownedCards(db, gid, userId, req.cardIds);
  const seed = seedOf(opts);
  const id = newId('m', now);
  const me = { userId, name: await username(db, userId) };

  const m: StoredMatch = {
    id,
    groupId: gid,
    mode,
    pace: null,
    status: 'active',
    difficulty: null,
    players: { a: me, b: { userId: '', name: '' } },
    cardIds: { a: mine.map((c) => c.id), b: [] },
    seed,
    setup: null,
    state: null,
    events: [],
    steps: [],
    pending: {},
    deadline: null,
    result: null,
    finalized: false,
    createdAt: now,
    updatedAt: now,
  };

  let foeCards: BattleCardInput[] = [];
  if (mode === 'bot') {
    if (!DIFFICULTIES.includes(opponent as Difficulty)) fail(400, 'Niveau de bot inconnu.');
    const level = BOT_LEVELS.find((l) => l.id === opponent)!;
    m.difficulty = opponent as Difficulty;
    m.players.b = { userId: `bot:${level.id}`, name: `Bots · ${level.label}` };
    foeCards = botTeam(level, seed + 1).map((c) => toBattleCard({ ...c, rarity: level.rarity }));
    m.cardIds.b = foeCards.map((c) => c.id);
  } else {
    if (!opponent) fail(400, 'Choisis un adversaire.');
    if (opponent === userId) fail(400, 'Tu ne peux pas te combattre toi-même.');
    const foe = await db.hget<Member>(K.members(gid), opponent);
    if (!foe) fail(404, 'Adversaire introuvable dans ce groupe.');
    m.players.b = { userId: opponent, name: await username(db, opponent) };
    if (mode === 'ghost') {
      const team = await defenseTeam(db, gid, foe!);
      if (!team.length) fail(400, "Cet adversaire n'a encore aucune carte.");
      foeCards = team.map(cardInput);
      m.cardIds.b = team.map((c) => c.id);
    } else {
      const pace: Pace = req.pace === 'slow' ? 'slow' : 'live';
      m.pace = pace;
      m.status = 'pending';
      m.deadline = now + PENDING_MS;
    }
  }

  if (m.status === 'active') {
    m.setup = {
      seed,
      sides: [
        { playerId: m.players.a.userId, name: m.players.a.name, cards: mine.map(cardInput) },
        { playerId: m.players.b.userId, name: m.players.b.name, cards: foeCards },
      ],
    };
    const start = createBattle(m.setup);
    m.state = start.state;
    m.events = start.events;
  }

  await saveMatch(db, m);
  await indexForUser(db, userId, gid, id);
  if (mode !== 'bot') await indexForUser(db, m.players.b.userId, gid, id);
  // Prévient le reste du jeu (alerte au joueur défié). Sans abonné, ne fait rien.
  if (mode !== 'bot') await emitChallenge({ groupId: gid, matchId: id, mode, pace: m.pace, from: m.players.a, to: m.players.b });
  return { match: toView(m, userId, 0, now) };
}

export async function acceptMatch(
  db: RedisLike,
  userId: string,
  req: AcceptRequest,
  opts?: ServiceOptions,
): Promise<{ match: MatchView }> {
  const now = nowOf(opts);
  const matchId = String(req?.matchId ?? '');
  return mutate(
    db,
    matchId,
    now,
    async (m) => {
      const side = requireSide(m, userId);
      maintain(m, now);
      if (m.status === 'expired') fail(409, 'Ce défi a expiré.');
      if (m.status !== 'pending') fail(409, 'Ce défi a déjà reçu une réponse.');
      if (side !== 'b') fail(403, 'Seul·e la personne défiée peut accepter.');
      await requireMember(db, m.groupId, userId);
      const theirs = await ownedCards(db, m.groupId, userId, req.cardIds);
      // Les cartes du créateur ont pu changer de main depuis le défi : on recharge ce qu'il possède encore.
      const created = (await db.mget<(Card | null)[]>(...m.cardIds.a.map(K.card))).filter(
        (c): c is Card => !!c && c.groupId === m.groupId && c.ownerId === m.players.a.userId,
      );
      if (!created.length) {
        m.status = 'expired';
        m.deadline = null;
        m.updatedAt = now;
        fail(409, "Ce défi n'est plus valable : son auteur n'a plus ces cartes.");
      }
      m.cardIds = { a: created.map((c) => c.id), b: theirs.map((c) => c.id) };
      m.setup = {
        seed: m.seed,
        sides: [
          { playerId: m.players.a.userId, name: m.players.a.name, cards: created.map(cardInput) },
          { playerId: m.players.b.userId, name: m.players.b.name, cards: theirs.map(cardInput) },
        ],
      };
      const start = createBattle(m.setup);
      m.state = start.state;
      m.events = start.events;
      m.status = 'active';
      m.deadline = now + TURN_SECONDS[m.pace ?? 'live'] * 1000;
      m.updatedAt = now;
    },
    (m) => ({ match: toView(m, userId, 0, now) }),
  );
}

export async function declineMatch(
  db: RedisLike,
  userId: string,
  req: DeclineRequest,
  opts?: ServiceOptions,
): Promise<{ ok: true }> {
  const now = nowOf(opts);
  return mutate(
    db,
    String(req?.matchId ?? ''),
    now,
    (m) => {
      requireSide(m, userId);
      maintain(m, now);
      if (m.status === 'expired') fail(409, 'Ce défi a expiré.');
      if (m.status !== 'pending') fail(409, 'Ce défi a déjà reçu une réponse.');
      m.status = 'declined';
      m.deadline = null;
      m.updatedAt = now;
    },
    () => ({ ok: true as const }),
  );
}

function doForfeit(m: StoredMatch, side: SideId, now: number) {
  if (m.status === 'pending') {
    // Abandonner un défi pas encore accepté revient à l'annuler / le refuser.
    m.status = 'declined';
    m.deadline = null;
    m.updatedAt = now;
    return;
  }
  if (m.status !== 'active' || !m.state) fail(409, 'Ce match est déjà terminé.');
  if (m.mode !== 'duel' && side !== 'a') fail(403, 'Ce match se joue sans toi : ton équipe est pilotée par l’IA.');
  applyStep(m, { [side]: { kind: 'forfeit' } }, now);
}

export async function act(db: RedisLike, userId: string, req: ActRequest, opts?: ServiceOptions): Promise<{ match: MatchView }> {
  const now = nowOf(opts);
  const action = req?.action as Action | undefined;
  if (!action || typeof action !== 'object' || typeof action.kind !== 'string') fail(400, 'Action manquante.');
  return mutate(
    db,
    String(req.matchId ?? ''),
    now,
    (m) => {
      const side = requireSide(m, userId);
      if (m.status === 'pending') {
        const expired = maintain(m, now);
        fail(409, expired ? 'Ce défi a expiré.' : "Le défi n'a pas encore été accepté.");
      }
      if (m.status !== 'active' || !m.state) fail(409, 'Ce match est terminé.');
      if (m.mode !== 'duel' && side !== 'a') fail(403, 'Ce match se joue sans toi : ton équipe est pilotée par l’IA.');

      if (action!.kind === 'forfeit') {
        doForfeit(m, side, now);
        return;
      }

      // Duel : si tu ne peux plus rien apporter à ce pas et que l'échéance est passée, le pilote joue d'abord.
      const canPlay = m.state.awaiting[side] && !m.pending[side];
      if (!canPlay) autopilot(m, now);
      if (m.status !== 'active') fail(409, 'Ce match est terminé.');

      if (req.turn !== m.state!.turn) fail(409, 'Ce tour est déjà passé : recharge le combat.');
      if (!m.state!.awaiting[side]) fail(409, "Ce n'est pas à toi de jouer.");
      if (m.pending[side]) fail(409, 'Tu as déjà joué ce tour.');
      if (!isLegal(m.state!, side, action!)) fail(400, 'Action impossible pour le moment.');

      if (m.mode === 'duel') {
        m.pending[side] = action!;
        m.updatedAt = now;
        const ready = (['a', 'b'] as SideId[]).every((s) => !m.state!.awaiting[s] || m.pending[s]);
        if (ready) applyStep(m, { ...m.pending }, now);
        else autopilot(m, now);
      } else {
        const diff: Difficulty = m.mode === 'bot' ? (m.difficulty ?? 'moyen') : 'dur';
        const step: Step = { a: action! };
        if (m.state!.awaiting.b) step.b = aiAction(m, 'b', diff);
        applyStep(m, step, now);
        driveAi(m, now);
      }
    },
    (m) => ({ match: toView(m, userId, req.since ?? 0, now) }),
  );
}

export async function forfeit(
  db: RedisLike,
  userId: string,
  req: ForfeitRequest,
  opts?: ServiceOptions,
): Promise<{ match: MatchView }> {
  const now = nowOf(opts);
  return mutate(
    db,
    String(req?.matchId ?? ''),
    now,
    (m) => {
      const side = requireSide(m, userId);
      maintain(m, now);
      doForfeit(m, side, now);
    },
    (m) => ({ match: toView(m, userId, 0, now) }),
  );
}

/** Lit un match ; applique au passage l'expiration et le pilote automatique si nécessaire. */
async function readMatch(db: RedisLike, id: string, now: number): Promise<StoredMatch> {
  const m = await loadMatch(db, id);
  if (!needsMaintenance(m, now)) return m;
  return mutate(
    db,
    id,
    now,
    (fresh) => {
      maintain(fresh, now);
    },
    (fresh) => fresh,
  );
}

export async function getMatch(
  db: RedisLike,
  userId: string,
  req: { id: string; since?: number },
  opts?: ServiceOptions,
): Promise<{ match: MatchView }> {
  const now = nowOf(opts);
  const m = await readMatch(db, String(req?.id ?? ''), now);
  requireSide(m, userId);
  return { match: toView(m, userId, req.since ?? 0, now) };
}

export async function listMatches(
  db: RedisLike,
  userId: string,
  req: { groupId: string },
  opts?: ServiceOptions,
): Promise<ListResponse> {
  const now = nowOf(opts);
  const gid = String(req?.groupId ?? '');
  await requireMember(db, gid, userId);
  const ids = await db.lrange<string>(K.userMatches(userId, gid), 0, USER_LIST_MAX - 1);
  const out: ListResponse = { incoming: [], active: [], history: [] };
  if (!ids.length) return out;
  const raw = await db.mget<(StoredMatch | null)[]>(...ids.map(String).map(K.match));
  for (let m of raw) {
    if (!m || !sideOf(m, userId)) continue;
    if (needsMaintenance(m, now)) m = await readMatch(db, m.id, now);
    const s = toSummary(m, userId);
    if (m.status === 'pending') (s.you === 'b' ? out.incoming : out.active).push(s);
    else if (m.status === 'active') out.active.push(s);
    else out.history.push(s);
  }
  const recent = (x: MatchSummary, y: MatchSummary) => y.updatedAt - x.updatedAt;
  out.incoming.sort(recent);
  out.active.sort(recent);
  out.history.sort(recent);
  return out;
}
