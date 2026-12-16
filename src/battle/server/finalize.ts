/**
 * Fin de match : calcul du résultat et crédit des récompenses (pièces, XP, classement).
 * Idempotent : drapeau `finalized` sur le match + clé `baston:done:{id}` posée en nx
 * avant tout crédit, pour ne jamais payer deux fois.
 */
import { BOT_LEVELS, eloUpdate } from '../../../lib/game';
import { emitMatchFinalized } from '../bridges';
import type { MatchResult } from '../protocol';
import type { SideId } from '../types';
import {
  type Card,
  type FeedEvent,
  type HistoryEntry,
  type Member,
  type RedisLike,
  type StoredMatch,
  HISTORY_MAX,
  K,
  MATCH_TTL_S,
  newId,
  saveMatch,
} from './store';

/** Calcule le résultat d'un match terminé (sans rien écrire). `elo` : classements actuels des deux camps. */
export function computeResult(m: StoredMatch, elo: Record<SideId, number> | null): MatchResult {
  const s = m.state!;
  const winner = s.winner ?? 'draw';
  const reason = s.endReason ?? 'ko';
  const aWon = winner === 'a';
  const bWon = winner === 'b';
  const draw = winner === 'draw';
  let eloDelta = 0;
  if (m.mode !== 'bot' && elo && !draw) eloDelta = eloUpdate(elo.a, elo.b, aWon).delta;

  let coins: Record<SideId, number>;
  let xp: Record<SideId, number>;
  if (m.mode === 'bot') {
    const level = BOT_LEVELS.find((l) => l.id === m.difficulty) ?? BOT_LEVELS[0];
    coins = { a: aWon ? level.reward : Math.round(level.reward / 3), b: 0 };
    xp = { a: aWon ? 30 : 12, b: 0 };
  } else if (m.mode === 'ghost') {
    coins = { a: aWon ? 30 : 10, b: bWon ? 15 : 5 };
    xp = { a: aWon ? 30 : 12, b: bWon ? 25 : 10 };
  } else {
    coins = { a: aWon ? 30 : 10, b: bWon ? 30 : 10 };
    xp = { a: aWon ? 30 : 12, b: bWon ? 30 : 12 };
  }
  return { winner, reason, eloDelta, coins, xp, turns: s.turn };
}

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n}`;

function feedText(m: StoredMatch, r: MatchResult): string {
  const A = m.players.a.name;
  const B = m.players.b.name;
  const how = r.reason === 'forfeit' ? ' par abandon' : r.reason === 'timeout' ? ' aux points' : '';
  if (m.mode === 'ghost') {
    if (r.winner === 'draw') return `${A} a fait match nul contre l'équipe de ${B}.`;
    return r.winner === 'a'
      ? `${A} a battu l'équipe de ${B}${how} (${signed(r.eloDelta)} pts).`
      : `${A} a perdu contre l'équipe de ${B}${how} (${signed(r.eloDelta)} pts).`;
  }
  if (r.winner === 'draw') return `${A} et ${B} ont fait match nul en duel.`;
  const [w, l] = r.winner === 'a' ? [A, B] : [B, A];
  const d = r.winner === 'a' ? r.eloDelta : -r.eloDelta;
  return `${w} a battu ${l} en duel${how} (${signed(d)} pts).`;
}

/**
 * Termine le match s'il est fini et pas encore réglé : remplit `m.result`, sauvegarde,
 * puis crédite membres et cartes, pousse le feed et l'historique.
 */
export async function finalizeMatch(db: RedisLike, m: StoredMatch, now: number): Promise<void> {
  if (m.finalized || !m.state || m.state.phase !== 'over') return;
  const gid = m.groupId;
  const ranked = m.mode !== 'bot';
  const humans: SideId[] = ranked ? ['a', 'b'] : ['a'];

  const members: Partial<Record<SideId, Member | null>> = {};
  for (const side of humans) members[side] = await db.hget<Member>(K.members(gid), m.players[side].userId);
  const elo = ranked ? { a: members.a?.elo ?? 1000, b: members.b?.elo ?? 1000 } : null;
  const r = computeResult(m, elo);

  m.result = r;
  m.finalized = true;
  m.status = 'over';
  m.deadline = null;
  m.updatedAt = now;
  await saveMatch(db, m);

  // Garde-fou contre un double crédit (deux requêtes concurrentes, verrou expiré…).
  const first = await db.set(K.done(m.id), 1, { nx: true, ex: MATCH_TTL_S });
  if (!first) return;

  const winner = r.winner;
  for (const side of humans) {
    const mem = members[side];
    const won = winner === side;
    const lost = winner !== 'draw' && !won;
    if (mem) {
      const elo = ranked ? (side === 'a' ? mem.elo + r.eloDelta : mem.elo - r.eloDelta) : mem.elo;
      await db.hset(K.members(gid), {
        [mem.userId]: {
          ...mem,
          elo,
          coins: mem.coins + r.coins[side],
          wins: mem.wins + (won ? 1 : 0),
          losses: mem.losses + (lost ? 1 : 0),
        },
      });
    }
    const ids = m.setup?.sides[side === 'a' ? 0 : 1].cards.map((c) => c.id) ?? [];
    for (const cid of ids) {
      const card = await db.get<Card>(K.card(cid));
      if (!card || card.groupId !== gid) continue;
      await db.set(K.card(cid), {
        ...card,
        xp: card.xp + r.xp[side],
        wins: card.wins + (won ? 1 : 0),
        losses: card.losses + (lost ? 1 : 0),
      });
    }
  }

  // Comme la base : pas d'événement de feed pour un entraînement contre les bots.
  if (ranked) {
    const ev: FeedEvent = { id: newId('e', now), at: now, kind: 'combat', text: feedText(m, r) };
    await db.lpush(K.feed(gid), ev);
    await db.ltrim(K.feed(gid), 0, 149);
  }

  const entry: HistoryEntry = { id: m.id, mode: m.mode, pace: m.pace, players: m.players, result: r, endedAt: now };
  await db.lpush(K.history(gid), entry);
  await db.ltrim(K.history(gid), 0, HISTORY_MAX - 1);

  // Prévient le reste du jeu (économie, défis de soirée). Sans abonné, ne fait rien.
  await emitMatchFinalized({ ...entry, groupId: gid, difficulty: m.difficulty });
}
