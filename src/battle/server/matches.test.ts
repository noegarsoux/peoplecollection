/**
 * Tests du service de matchs Baston, avec un faux Redis en mémoire.
 * Lancer : npx tsx --test src/battle/server/matches.test.ts
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { Card } from '../../../lib/game';
import { legalActions } from '../engine';
import type { MatchView } from '../protocol';
import type { Action, BattleState, SideId } from '../types';
import { finalizeMatch } from './finalize';
import { HttpError, acceptMatch, act, createMatch, declineMatch, forfeit, getMatch, listMatches } from './matches';
import { MemoryRedis } from './memory-redis';
import { type Member, type StoredMatch, K } from './store';

const GID = 'g1';
let T = 1_800_000_000_000;
let db: MemoryRedis;
let seq = 0;
const opts = () => ({ now: T, random: () => ((seq = (seq * 9301 + 49297) % 233280), seq / 233280) });

function member(userId: string, elo = 1000): Member {
  return {
    userId,
    coins: 100,
    elo,
    films: 5,
    filmsAt: 0,
    lastDaily: '',
    team: [],
    wins: 0,
    losses: 0,
    captures: 0,
    trades: 0,
    joinedAt: 0,
  };
}

function card(id: string, ownerId: string, type: Card['type'], groupId = GID): Card {
  return {
    id,
    groupId,
    ownerId,
    creatorId: ownerId,
    nickname: id,
    title: `Titre ${id}`,
    type,
    rarity: 'rare',
    holo: false,
    stats: { pv: 70, atk: 60, def: 55, vit: 60 },
    abilities: [
      { name: 'Tape', description: '', kind: 'frappe', power: 40, cost: 1 },
      { name: 'Truc', description: '', kind: 'boost', power: 30, cost: 2 },
    ],
    flavor: '',
    traits: [],
    serial: 1,
    xp: 0,
    wins: 0,
    losses: 0,
    photo: `photos/${id}.jpg`,
    aiSource: 'secours',
    createdAt: 0,
  };
}

async function seedWorld() {
  db = new MemoryRedis(() => T);
  seq = 7;
  for (const [id, name] of [
    ['alice', 'Alice'],
    ['bob', 'Bob'],
    ['carol', 'Carol'],
  ]) {
    await db.set(K.user(id), { id, username: name });
  }
  await db.hset(K.members(GID), { alice: member('alice', 1000), bob: member('bob', 1100), carol: member('carol') });
  const cards = [
    card('a1', 'alice', 'Chaos'),
    card('a2', 'alice', 'Danseur'),
    card('a3', 'alice', 'Nocturne'),
    card('b1', 'bob', 'Chill'),
    card('b2', 'bob', 'Stratège'),
    card('b3', 'bob', 'Gourmand'),
    card('x1', 'alice', 'Chill', 'autre-groupe'),
  ];
  for (const c of cards) {
    await db.set(K.card(c.id), c);
    if (c.groupId === GID) await db.zadd(K.cards(GID), c.createdAt, c.id);
  }
}

const mem = async (uid: string) => (await db.hget<Member>(K.members(GID), uid))!;
const cardOf = async (id: string) => (await db.get<Card>(K.card(id)))!;
const stored = async (id: string) => (await db.get<StoredMatch>(K.match(id)))!;

/** Une action légale, en privilégiant les capacités (le combat avance plus vite). */
function pick(state: BattleState, side: SideId): Action {
  const legal = legalActions(state, side);
  return legal.find((a) => a.kind === 'move') ?? legal[0];
}

async function rejects(p: Promise<unknown>, status: number, re?: RegExp) {
  await assert.rejects(p, (e: unknown) => {
    assert.ok(e instanceof HttpError, `HttpError attendue, reçu ${e}`);
    assert.equal(e.status, status, e.message);
    if (re) assert.match(e.message, re);
    return true;
  });
}

beforeEach(seedWorld);

describe('mode bot', () => {
  it('se joue jusqu’au bout et crédite les récompenses une seule fois', async () => {
    const { match } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'bot', opponent: 'facile', cardIds: ['a1', 'a2', 'a3'] },
      opts(),
    );
    assert.equal(match.status, 'active');
    assert.equal(match.you, 'a');
    assert.equal(match.players.b.userId, 'bot:facile');
    assert.equal(match.state!.rng, 0);
    assert.equal(match.state!.seed, 0);
    assert.equal(match.events.length, match.eventCount);
    assert.ok(match.state!.sides.a.team[0].imageUrl?.startsWith('/api/photo/a1'));

    let v: MatchView = match;
    for (let i = 0; i < 200 && v.status === 'active'; i++) {
      assert.ok(v.state!.awaiting.a, 'le joueur doit toujours être attendu en mode bot');
      T += 1000;
      const since = v.eventCount;
      ({ match: v } = await act(db, 'alice', { matchId: v.id, action: pick(v.state!, 'a'), turn: v.state!.turn, since }, opts()));
      assert.equal(v.eventCount - v.events.length, since, 'events renvoyés depuis since');
      assert.equal(v.state!.rng, 0);
    }
    assert.equal(v.status, 'over');
    const r = v.result!;
    assert.ok(r);
    assert.equal(r.eloDelta, 0);
    const won = r.winner === 'a';
    assert.equal(r.coins.a, won ? 10 : Math.round(10 / 3));
    assert.equal(r.xp.a, won ? 30 : 12);

    const m1 = await mem('alice');
    assert.equal(m1.coins, 100 + r.coins.a);
    assert.equal(m1.elo, 1000);
    assert.equal(m1.wins + m1.losses, r.winner === 'draw' ? 0 : 1);
    assert.equal((await cardOf('a1')).xp, r.xp.a);

    // Plus d'action possible, et relire / refinaliser ne recrédite rien.
    await rejects(act(db, 'alice', { matchId: v.id, action: { kind: 'guard' }, turn: v.state!.turn }, opts()), 409);
    await getMatch(db, 'alice', { id: v.id }, opts());
    const s = await stored(v.id);
    assert.equal(s.finalized, true);
    await finalizeMatch(db, { ...s, finalized: false }, T);
    assert.equal((await mem('alice')).coins, 100 + r.coins.a);
    assert.equal((await cardOf('a1')).xp, r.xp.a);
    assert.equal((await db.lrange(K.feed(GID), 0, -1)).length, 0, 'pas de feed pour un entraînement');
    assert.equal((await db.lrange(K.history(GID), 0, -1)).length, 1);

    // Le journal complet permet de rejouer le combat.
    const full = await getMatch(db, 'alice', { id: v.id, since: 0 }, opts());
    assert.equal(full.match.events.length, full.match.eventCount);
    assert.equal(full.match.events.at(-1)!.t, 'end');
  });

  it('abandon : défaite par forfait', async () => {
    const { match } = await createMatch(db, 'alice', { groupId: GID, mode: 'bot', opponent: 'dur', cardIds: ['a1'] }, opts());
    const { match: v } = await forfeit(db, 'alice', { matchId: match.id }, opts());
    assert.equal(v.status, 'over');
    assert.equal(v.result!.winner, 'b');
    assert.equal(v.result!.reason, 'forfeit');
    assert.equal((await mem('alice')).coins, 100 + Math.round(35 / 3));
  });
});

describe('mode fantôme', () => {
  it('met à jour le classement des deux joueurs', async () => {
    const { match } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'ghost', opponent: 'bob', cardIds: ['a1', 'a2'] },
      opts(),
    );
    assert.deepEqual(
      match.state!.sides.b.team.map((f) => f.cardId).sort(),
      ['b1', 'b2', 'b3'],
      'sans équipe enregistrée : ses 3 meilleures cartes',
    );
    let v = match;
    for (let i = 0; i < 200 && v.status === 'active'; i++) {
      ({ match: v } = await act(db, 'alice', { matchId: v.id, action: pick(v.state!, 'a'), turn: v.state!.turn }, opts()));
    }
    assert.equal(v.status, 'over');
    const r = v.result!;
    const aWon = r.winner === 'a';
    const bWon = r.winner === 'b';
    if (r.winner !== 'draw') assert.notEqual(r.eloDelta, 0);
    const alice = await mem('alice');
    const bob = await mem('bob');
    assert.equal(alice.elo, 1000 + r.eloDelta);
    assert.equal(bob.elo, 1100 - r.eloDelta);
    assert.equal(alice.coins, 100 + (aWon ? 30 : 10));
    assert.equal(bob.coins, 100 + (bWon ? 15 : 5));
    assert.equal((await cardOf('a1')).xp, aWon ? 30 : 12);
    assert.equal((await cardOf('b1')).xp, bWon ? 25 : 10);
    const feed = await db.lrange<{ kind: string; text: string }>(K.feed(GID), 0, -1);
    assert.equal(feed.length, 1);
    assert.equal(feed[0].kind, 'combat');
    assert.match(feed[0].text, /Alice.*Bob.*pts/);

    // Le défenseur voit le match dans son historique, mais ne peut pas y jouer.
    const list = await listMatches(db, 'bob', { groupId: GID }, opts());
    assert.equal(list.history[0]?.id, v.id);
    assert.equal(list.history[0].you, 'b');
    assert.equal(list.history[0].foeName, 'Alice');
  });

  it('utilise l’équipe de défense enregistrée', async () => {
    await db.hset(K.members(GID), { bob: { ...member('bob', 1100), team: ['b2'] } });
    const { match } = await createMatch(db, 'alice', { groupId: GID, mode: 'ghost', opponent: 'bob', cardIds: ['a1'] }, opts());
    assert.deepEqual(
      match.state!.sides.b.team.map((f) => f.cardId),
      ['b2'],
    );
    await rejects(act(db, 'bob', { matchId: match.id, action: pick(match.state!, 'b'), turn: 1 }, opts()), 403);
  });
});

describe('mode duel', () => {
  async function startDuel(pace: 'live' | 'slow' = 'live') {
    const { match } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1', 'a2'], pace },
      opts(),
    );
    assert.equal(match.status, 'pending');
    assert.equal(match.state, null);
    const { match: accepted } = await acceptMatch(db, 'bob', { matchId: match.id, cardIds: ['b1', 'b2'] }, opts());
    return accepted;
  }

  it('défi, actions cachées, résolution à deux, erreurs de tour et d’action', async () => {
    const { match } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1', 'a2'] },
      opts(),
    );
    const inBob = await listMatches(db, 'bob', { groupId: GID }, opts());
    assert.equal(inBob.incoming[0]?.id, match.id);
    assert.equal(inBob.incoming[0].yourTurn, true);
    assert.equal((await listMatches(db, 'alice', { groupId: GID }, opts())).active[0]?.id, match.id);
    await rejects(act(db, 'alice', { matchId: match.id, action: { kind: 'guard' }, turn: 1 }, opts()), 409);
    await rejects(acceptMatch(db, 'alice', { matchId: match.id, cardIds: ['a3'] }, opts()), 403);
    await rejects(getMatch(db, 'carol', { id: match.id }, opts()), 403);

    const { match: b0 } = await acceptMatch(db, 'bob', { matchId: match.id, cardIds: ['b1', 'b2', 'b3'] }, opts());
    assert.equal(b0.status, 'active');
    assert.equal(b0.you, 'b');
    assert.equal(b0.deadline, T + 45_000);
    await rejects(acceptMatch(db, 'bob', { matchId: match.id, cardIds: ['b1'] }, opts()), 409);

    const st = b0.state!;
    const aAct = pick(st, 'a');
    // Mauvais tour, action illégale.
    await rejects(act(db, 'alice', { matchId: match.id, action: aAct, turn: 5 }, opts()), 409);
    await rejects(act(db, 'alice', { matchId: match.id, action: { kind: 'move', move: 'nimporte-quoi' }, turn: 1 }, opts()), 400);
    await rejects(act(db, 'alice', { matchId: match.id, action: { kind: 'switch', to: 7 }, turn: 1 }, opts()), 400);

    const { match: a1 } = await act(db, 'alice', { matchId: match.id, action: aAct, turn: 1 }, opts());
    assert.equal(a1.youSubmitted, true);
    assert.equal(a1.foeSubmitted, false);
    assert.equal(a1.state!.turn, 1);
    await rejects(act(db, 'alice', { matchId: match.id, action: aAct, turn: 1 }, opts()), 409, /déjà joué/);

    // Bob voit qu'Alice a joué, mais pas ce qu'elle a joué.
    const { match: seen } = await getMatch(db, 'bob', { id: match.id, since: b0.eventCount }, opts());
    assert.equal(seen.foeSubmitted, true);
    assert.equal(seen.youSubmitted, false);
    assert.equal(seen.events.length, 0);
    assert.ok(!JSON.stringify(seen).includes('pending'));

    const evBefore = seen.eventCount;
    const { match: b1 } = await act(db, 'bob', { matchId: match.id, action: pick(st, 'b'), turn: 1, since: evBefore }, opts());
    assert.ok(b1.eventCount > evBefore, 'le pas est résolu');
    assert.equal(b1.events.length, b1.eventCount - evBefore);
    assert.equal(b1.youSubmitted, false);
    assert.equal(b1.foeSubmitted, false);
    assert.equal((await stored(match.id)).steps.length, 1);

    // On joue jusqu'au bout, chacun quand il est attendu.
    let v = b1;
    for (let i = 0; i < 300 && v.status === 'active'; i++) {
      for (const [uid, side] of [
        ['alice', 'a'],
        ['bob', 'b'],
      ] as const) {
        if (v.status !== 'active' || !v.state!.awaiting[side]) continue;
        const cur = (await getMatch(db, uid, { id: match.id }, opts())).match;
        if (cur.status !== 'active' || !cur.state!.awaiting[side] || cur.youSubmitted) continue;
        ({ match: v } = await act(db, uid, { matchId: match.id, action: pick(cur.state!, side), turn: cur.state!.turn }, opts()));
      }
    }
    assert.equal(v.status, 'over');
    const r = v.result!;
    const alice = await mem('alice');
    const bob = await mem('bob');
    assert.equal(alice.elo, 1000 + r.eloDelta);
    assert.equal(bob.elo, 1100 - r.eloDelta);
    assert.equal(alice.coins, 100 + (r.winner === 'a' ? 30 : 10));
    assert.equal(bob.coins, 100 + (r.winner === 'b' ? 30 : 10));
    assert.equal((await cardOf('b3')).xp, r.winner === 'b' ? 30 : 12);
    assert.equal((await db.lrange(K.feed(GID), 0, -1)).length, 1);
  });

  it('pilote automatique après l’échéance (une résolution par lecture)', async () => {
    const m0 = await startDuel('live');
    await act(db, 'alice', { matchId: m0.id, action: pick(m0.state!, 'a'), turn: 1 }, opts());
    T += 30_000;
    let { match: v } = await getMatch(db, 'alice', { id: m0.id }, opts());
    assert.equal((await stored(m0.id)).steps.length, 0, 'pas encore en retard');
    assert.equal(v.youSubmitted, true);

    T += 20_000; // 50 s > 45 s
    ({ match: v } = await getMatch(db, 'alice', { id: m0.id }, opts()));
    let s = await stored(m0.id);
    assert.equal(s.steps.length, 1, 'Bob a joué en pilote automatique');
    assert.ok(s.steps[0].a && s.steps[0].b);
    assert.equal(v.deadline, T + 45_000);
    assert.equal(v.youSubmitted, false);

    // Nouvelle lecture au même instant : rien de plus.
    await getMatch(db, 'bob', { id: m0.id }, opts());
    assert.equal((await stored(m0.id)).steps.length, 1);

    // Personne ne joue : les deux camps passent en pilote automatique.
    if (v.status === 'active') {
      T += 46_000;
      const list = await listMatches(db, 'bob', { groupId: GID }, opts());
      assert.ok(list.active.some((x) => x.id === m0.id) || list.history.some((x) => x.id === m0.id));
      s = await stored(m0.id);
      assert.equal(s.steps.length, 2);
    }
  });

  it('pilote automatique à l’écriture : l’action en retard du joueur passe, l’adversaire est joué', async () => {
    const m0 = await startDuel('slow');
    assert.equal(m0.deadline, T + 24 * 3600 * 1000);
    T += 25 * 3600 * 1000;
    const { match: v } = await act(db, 'alice', { matchId: m0.id, action: pick(m0.state!, 'a'), turn: 1 }, opts());
    const s = await stored(m0.id);
    assert.equal(s.steps.length, 1);
    assert.deepEqual(s.steps[0].a, pick(m0.state!, 'a'));
    assert.ok(v.eventCount > m0.eventCount);
  });

  it('abandon en duel', async () => {
    const m0 = await startDuel();
    const { match: v } = await forfeit(db, 'bob', { matchId: m0.id }, opts());
    assert.equal(v.result!.winner, 'a');
    assert.equal(v.result!.reason, 'forfeit');
    assert.equal((await mem('alice')).wins, 1);
    assert.equal((await mem('bob')).losses, 1);
  });

  it('refus et expiration', async () => {
    const { match: d1 } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1'] },
      opts(),
    );
    assert.deepEqual(await declineMatch(db, 'bob', { matchId: d1.id }, opts()), { ok: true });
    assert.equal((await getMatch(db, 'alice', { id: d1.id }, opts())).match.status, 'declined');
    await rejects(acceptMatch(db, 'bob', { matchId: d1.id, cardIds: ['b1'] }, opts()), 409);

    // Annulation par le créateur.
    const { match: d2 } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1'] },
      opts(),
    );
    await declineMatch(db, 'alice', { matchId: d2.id }, opts());
    assert.equal((await getMatch(db, 'bob', { id: d2.id }, opts())).match.status, 'declined');

    const { match: d3 } = await createMatch(
      db,
      'alice',
      { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1'] },
      opts(),
    );
    T += 25 * 3600 * 1000;
    assert.equal((await getMatch(db, 'bob', { id: d3.id }, opts())).match.status, 'expired');
    await rejects(acceptMatch(db, 'bob', { matchId: d3.id, cardIds: ['b1'] }, opts()), 409, /expiré/);
    const hist = (await listMatches(db, 'alice', { groupId: GID }, opts())).history.map((x) => x.status).sort();
    assert.deepEqual(hist, ['declined', 'declined', 'expired']);
  });
});

describe('validation', () => {
  it('refuse les cartes invalides et les adversaires impossibles', async () => {
    const base = { groupId: GID, mode: 'bot' as const, opponent: 'facile' };
    await rejects(createMatch(db, 'alice', { ...base, cardIds: ['b1'] }, opts()), 403);
    await rejects(createMatch(db, 'alice', { ...base, cardIds: ['x1'] }, opts()), 404);
    await rejects(createMatch(db, 'alice', { ...base, cardIds: ['a1', 'a1'] }, opts()), 400);
    await rejects(createMatch(db, 'alice', { ...base, cardIds: [] }, opts()), 400);
    await rejects(createMatch(db, 'alice', { ...base, cardIds: ['a1', 'a2', 'a3', 'a1'] }, opts()), 400);
    await rejects(createMatch(db, 'alice', { ...base, opponent: 'légendaire', cardIds: ['a1'] }, opts()), 400);
    await rejects(createMatch(db, 'mallory', { ...base, cardIds: ['a1'] }, opts()), 403);
    await rejects(createMatch(db, 'alice', { groupId: GID, mode: 'duel', opponent: 'alice', cardIds: ['a1'] }, opts()), 400);
    await rejects(createMatch(db, 'alice', { groupId: GID, mode: 'duel', opponent: 'mallory', cardIds: ['a1'] }, opts()), 404);
    await rejects(createMatch(db, 'alice', { groupId: GID, mode: 'ghost', opponent: 'carol', cardIds: ['a1'] }, opts()), 400);
    const { match } = await createMatch(db, 'alice', { groupId: GID, mode: 'duel', opponent: 'bob', cardIds: ['a1'] }, opts());
    await rejects(acceptMatch(db, 'bob', { matchId: match.id, cardIds: ['a2'] }, opts()), 403);
  });

  it('la vue n’expose jamais l’aléa', async () => {
    const { match } = await createMatch(db, 'alice', { groupId: GID, mode: 'bot', opponent: 'moyen', cardIds: ['a1'] }, opts());
    const s = await stored(match.id);
    assert.notEqual(s.state!.rng, 0);
    const { match: v } = await getMatch(db, 'alice', { id: match.id }, opts());
    assert.equal(v.state!.rng, 0);
    assert.equal(v.state!.seed, 0);
    assert.ok(!('setup' in v) && !('steps' in v) && !('pending' in v));
  });
});

describe('pilote distant (client)', () => {
  /** Redirige fetch('/api/baston/…') vers le service, comme le ferait la route. */
  function mockFetch(uid: () => string) {
    const svc = { create: createMatch, accept: acceptMatch, decline: declineMatch, act, forfeit } as const;
    globalThis.fetch = (async (input: string, init?: { method?: string; body?: string }) => {
      const url = new URL(input, 'http://x');
      const name = url.pathname.replace('/api/baston/', '');
      try {
        let out: unknown;
        if (init?.method === 'POST') out = await svc[name as keyof typeof svc](db, uid(), JSON.parse(init.body ?? '{}'), opts());
        else if (name === 'match')
          out = await getMatch(db, uid(), { id: url.searchParams.get('id')!, since: Number(url.searchParams.get('since')) }, opts());
        else out = await listMatches(db, uid(), { groupId: url.searchParams.get('groupId')! }, opts());
        return new Response(JSON.stringify(out), { status: 200 });
      } catch (e) {
        const he = e as HttpError;
        return new Response(JSON.stringify({ error: he.message }), { status: he.status ?? 500 });
      }
    }) as typeof fetch;
  }

  it('joue un match bot complet sans instantané en double', async () => {
    const { createRemoteDriver } = await import('../client/remote-driver');
    mockFetch(() => 'alice');
    const { match } = await createMatch(db, 'alice', { groupId: GID, mode: 'bot', opponent: 'facile', cardIds: ['a1'] }, opts());
    const drv = createRemoteDriver(match);
    const snaps: { events: number; state: BattleState; over: boolean }[] = [];
    drv.subscribe((s) => snaps.push({ events: s.events.length, state: s.state, over: !!s.result }));
    assert.equal(snaps.length, 1);
    assert.equal(snaps[0].events, match.eventCount);
    for (let i = 0; i < 200 && !snaps.at(-1)!.over; i++) await drv.act(pick(snaps.at(-1)!.state, 'a'));
    assert.ok(snaps.at(-1)!.over);
    const total = snaps.reduce((n, s) => n + s.events, 0);
    assert.equal(total, (await stored(match.id)).events.length, 'chaque événement livré une seule fois');
    await assert.rejects(drv.act({ kind: 'guard' }), /terminé/);
    drv.dispose();
  });
});
