import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import type { Card } from '@/lib/game';
import { ECONOMY } from '../config';
import { personKeyOf } from '../engine';
import { levelForXp, totalXpForLevel } from '../levels';
import { rollQuests } from '../quests';
import { seasonAt } from '../seasons';
import { EconomyService } from '../service';
import { MemoryEconomyStore } from '../store';
import { gameDayKey, gameWeekKey, isSoiree } from '../time';

const G = 'g1';
const ALICE = 'alice';
const BOB = 'bob';
// Mardi 15 décembre 2026, 14h à Paris (13h UTC) : pas en mode soirée.
const T0 = Date.UTC(2026, 11, 15, 13, 0, 0);
const HOUR = 3_600_000;

let store: MemoryEconomyStore;
let now: number;
let eco: EconomyService;
let serial = 0;

function card(over: Partial<Card> = {}): Card {
  serial++;
  return {
    id: `c${serial}`,
    groupId: G,
    ownerId: ALICE,
    creatorId: ALICE,
    subjectUserId: null,
    nickname: `Perso${serial}`,
    title: 'Le Test',
    type: 'Ambianceur' as Card['type'],
    rarity: 'commune',
    holo: false,
    stats: { pv: 100, atk: 50, def: 30, vit: 20 },
    abilities: [],
    flavor: '',
    traits: [],
    serial,
    xp: 0,
    wins: 0,
    losses: 0,
    photo: null,
    aiSource: 'secours',
    createdAt: now,
    ...over,
  };
}

async function capture(c: Card, baseFilms = 5) {
  const pre = await eco.precheckCapture(G, c.ownerId, { personKey: personKeyOf(c), nickname: c.nickname, baseFilms });
  const { rarity, notifications } = await eco.resolveRarity(G, c.ownerId, c.rarity);
  const final = { ...c, rarity };
  await store.saveCard(final);
  const out = await eco.onCapture(G, c.ownerId, final, pre);
  return { card: final, notes: [...notifications, ...out.notifications], out };
}

/** Modifie directement le profil stocké (le crée au besoin). */
async function patch(uid: string, fn: (p: NonNullable<Awaited<ReturnType<MemoryEconomyStore['loadProfile']>>>) => void) {
  await eco.setTitle(G, uid, null);
  const p = (await store.loadProfile(G, uid))!;
  fn(p);
  p.version++;
  assert.ok(await store.saveProfile(p, p.version - 1));
}

beforeEach(() => {
  store = new MemoryEconomyStore();
  store.coins.set(`${G}:${ALICE}`, 100);
  store.coins.set(`${G}:${BOB}`, 100);
  now = T0;
  eco = new EconomyService(store, () => now);
});

describe('temps', () => {
  it('la journée de jeu se termine à 6h (Paris)', () => {
    assert.equal(gameDayKey(Date.UTC(2026, 11, 16, 4, 30)), '2026-12-15'); // 5h30 Paris
    assert.equal(gameDayKey(Date.UTC(2026, 11, 16, 5, 30)), '2026-12-16'); // 6h30 Paris
    assert.equal(gameWeekKey(T0), '2026-W51');
  });
  it('mode soirée de 21h à 5h', () => {
    assert.equal(isSoiree(Date.UTC(2026, 11, 15, 20, 30)), true); // 21h30
    assert.equal(isSoiree(Date.UTC(2026, 11, 16, 3, 0)), true); // 4h
    assert.equal(isSoiree(T0), false);
  });
  it('saisons de 42 jours depuis le 30 novembre 2026', () => {
    assert.equal(seasonAt(T0).id, 1);
    assert.equal(seasonAt(T0).name, 'Nuits Blanches');
    assert.equal(seasonAt(T0 + 42 * 24 * HOUR).id, 2);
  });
});

describe('niveaux et quêtes', () => {
  it('courbe de niveaux cohérente', () => {
    for (const l of [1, 2, 10, 50, 99]) assert.equal(levelForXp(totalXpForLevel(l)), l);
    assert.equal(levelForXp(totalXpForLevel(10) - 1), 9);
  });
  it('quêtes déterministes et distinctes', () => {
    const a = rollQuests('alice', 'daily', '2026-12-15');
    const b = rollQuests('alice', 'daily', '2026-12-15');
    assert.deepEqual(a, b);
    assert.equal(new Set(a.map((q) => q.templateId)).size, ECONOMY.quests.dailyCount);
  });
});

describe('captures', () => {
  it('donne de l’XP et compte les nouvelles têtes', async () => {
    await capture(card());
    const s = await eco.state(G, ALICE);
    assert.equal(s.captures.today, 1);
    assert.equal(s.level.xp, ECONOMY.xp.capture + ECONOMY.xp.newPerson);
  });

  it('bonus x1,5 en mode soirée', async () => {
    now = Date.UTC(2026, 11, 15, 22, 0); // 23h Paris
    const { notes } = await capture(card());
    assert.ok(notes.some((n) => n.kind === 'soiree'));
    const s = await eco.state(G, ALICE);
    assert.equal(s.level.xp, (ECONOMY.xp.capture + ECONOMY.xp.newPerson) * 1.5);
  });

  it('refuse de recapturer la même personne trop vite, puis plus de 4 fois par semaine', async () => {
    const c = card({ nickname: 'Léo' });
    await capture(c);
    await assert.rejects(capture(card({ nickname: 'leo' })), /Tu viens déjà de capturer/);
    for (let i = 0; i < 3; i++) {
      now += 7 * HOUR;
      await capture(card({ nickname: 'Léo' }));
    }
    now += 7 * HOUR;
    await assert.rejects(capture(card({ nickname: 'Léo' })), /cette semaine/);
  });

  it('inconnus : pas de limite « même personne », bonus d’XP et quête dédiée', async () => {
    const stranger = () => card({ nickname: '', subjectKind: 'inconnu' } as Partial<Card>);
    await capture(stranger());
    await capture(stranger());
    const s = await eco.state(G, ALICE);
    assert.equal(s.captures.today, 2);
    assert.equal(s.level.xp >= 2 * (ECONOMY.xp.capture + ECONOMY.xp.stranger), true);
    assert.equal((await store.loadProfile(G, ALICE))!.counters.strangersCaptured, 2);
  });

  it('plafond quotidien personnel', async () => {
    for (let i = 0; i < ECONOMY.captures.dailyCap; i++) await capture(card());
    await assert.rejects(capture(card()), /captures du jour/);
    now += 24 * HOUR;
    await capture(card());
  });

  it('idempotent : le même événement ne compte qu’une fois', async () => {
    const { card: c } = await capture(card());
    await eco.onCapture(G, ALICE, c);
    const s = await eco.state(G, ALICE);
    assert.equal(s.captures.today, 1);
  });

  it('garantie Épique après 20 captures sans chance', async () => {
    let last;
    for (let i = 0; i < ECONOMY.pity.epicAfter; i++) {
      now += 10 * 60_000;
      if (i % ECONOMY.captures.dailyCap === 0 && i) now += 24 * HOUR;
      last = await capture(card());
    }
    assert.equal(last!.card.rarity, 'epique');
    assert.ok(last!.notes.some((n) => n.kind === 'pity'));
  });

  it('un seul Mythique par groupe et par saison', async () => {
    const a = await capture(card({ rarity: 'mythique' }));
    const b = await capture(card({ rarity: 'mythique', ownerId: BOB }));
    assert.equal(a.card.rarity, 'mythique');
    assert.equal(b.card.rarity, 'legendaire');
    assert.ok(b.notes.some((n) => n.kind === 'scarcity'));
    assert.ok(store.feedLog.some((f) => f.kind === 'mythique'));
  });

  it('se faire capturer rapporte aussi, et se capturer soi-même débloque Narcisse', async () => {
    await capture(card({ subjectUserId: BOB, nickname: 'Bob' }));
    const bob = await eco.state(G, BOB);
    assert.equal(bob.level.xp, ECONOMY.xp.beingCaptured);
    const { notes } = await capture(card({ subjectUserId: ALICE, nickname: 'Moi' }));
    assert.ok(notes.some((n) => n.kind === 'achievement' && n.achievementId === 'narcissus'));
  });

  it('pellicule bonus : achat en jetons, utilisée quand la pellicule normale est vide', async () => {
    await assert.rejects(eco.precheckCapture(G, ALICE, { personKey: 'n:x', nickname: 'X', baseFilms: 0 }), /Plus de pellicule/);
    await eco.buyFilm(G, ALICE);
    assert.equal(store.coins.get(`${G}:${ALICE}`), 100 - ECONOMY.captures.filmPrice);
    await capture(card(), 0);
    const s = await eco.state(G, ALICE);
    assert.equal(s.captures.bonusFilms, 0);
    await assert.rejects(eco.buyFilm(G, ALICE), /Il te faut 60 jetons/);
  });
});

describe('progression', () => {
  it('les jetons gagnés arrivent dans Member.coins', async () => {
    for (let i = 0; i < 5; i++) await eco.onBattle(G, ALICE, `b${i}`, true, true);
    const s = await eco.state(G, ALICE);
    assert.ok(s.level.level >= 2);
    assert.ok(store.coins.get(`${G}:${ALICE}`)! > 100);
  });

  it('quêtes : progression puis récompense', async () => {
    const s0 = await eco.state(G, ALICE);
    const q = s0.quests.daily[0];
    await assert.rejects(eco.claimQuest(G, ALICE, q.id), /pas encore terminée/);
    await patch(ALICE, (p) => (p.quests.daily[0].progress = q.target));
    const coinsBefore = store.coins.get(`${G}:${ALICE}`)!;
    const out = await eco.claimQuest(G, ALICE, q.id);
    assert.equal(store.coins.get(`${G}:${ALICE}`)! - coinsBefore, out.coinsPaid);
    await assert.rejects(eco.claimQuest(G, ALICE, q.id), /déjà/);
  });

  it('changer une quête : 1 gratuite puis payante', async () => {
    const s = await eco.state(G, ALICE);
    await eco.rerollQuest(G, ALICE, s.quests.daily[0].id);
    const s2 = await eco.state(G, ALICE);
    assert.notEqual(s2.quests.daily[0].templateId, s.quests.daily[0].templateId);
    await eco.rerollQuest(G, ALICE, s2.quests.daily[1].id);
    assert.equal(store.coins.get(`${G}:${ALICE}`), 100 - ECONOMY.quests.rerollPrice);
  });

  it('série de connexion : continue, puis casse', async () => {
    await eco.checkin(G, ALICE);
    await eco.checkin(G, ALICE);
    now += 24 * HOUR;
    await eco.checkin(G, ALICE);
    assert.equal((await eco.state(G, ALICE)).streak.current, 2);
    now += 72 * HOUR;
    await eco.checkin(G, ALICE);
    assert.equal((await eco.state(G, ALICE)).streak.current, 1);
  });

  it('écritures concurrentes : aucun événement perdu', async () => {
    await Promise.all(Array.from({ length: 5 }, (_, i) => eco.onBattle(G, ALICE, `p${i}`, true, false)));
    const p = (await store.loadProfile(G, ALICE))!;
    assert.equal(p.counters.battlesWon, 5);
  });

  it('événements engagement : idempotents, comptés dans les succès', async () => {
    const out = await eco.onExternal(G, ALICE, { kind: 'bounty.won', id: 'prime1' });
    await eco.onExternal(G, ALICE, { kind: 'bounty.won', id: 'prime1' });
    assert.ok(out.notifications.some((n) => n.kind === 'achievement' && n.achievementId === 'bounty'));
    assert.equal((await store.loadProfile(G, ALICE))!.counters.bountiesWon, 1);
  });

  it('mini-jeux : XP, succès et quête du jour', async () => {
    await eco.state(G, ALICE);
    // Une quête « joue 2 parties à L’Arrière-salle » posée à la main : le tirage du jour ne la sort pas toujours.
    await patch(ALICE, (p) => (p.quests.daily[0] = { id: 'test:d_minigames', templateId: 'd_minigames', kind: 'daily', target: 2, progress: 0, claimed: false, reward: { coins: 30, xp: 50 } }));
    const xp0 = (await store.loadProfile(G, ALICE))!.xp;
    await eco.onExternal(G, ALICE, { kind: 'minigame.played', id: 'mg:hl:r1' });
    const second = await eco.onExternal(G, ALICE, { kind: 'minigame.played', id: 'mg:quiz:r2' });
    await eco.onExternal(G, ALICE, { kind: 'minigame.played', id: 'mg:quiz:r2' });
    const won = await eco.onExternal(G, ALICE, { kind: 'tournament.won', id: 'mg:tournoi:t1' });
    const p = (await store.loadProfile(G, ALICE))!;
    assert.equal(p.counters.minigamesPlayed, 2, 'le même identifiant ne compte qu’une fois');
    assert.equal(p.counters.tournamentsWon, 1);
    assert.equal(p.xp - xp0, 2 * ECONOMY.xp.external['minigame.played'] + ECONOMY.xp.external['tournament.won'] + 100, 'XP des événements, plus le premier palier du succès');
    assert.ok(second.notifications.some((n) => n.kind === 'quest_completed' && n.questId === 'test:d_minigames'));
    assert.ok(won.notifications.some((n) => n.kind === 'achievement' && n.achievementId === 'champion'));
  });

  it('nouvelle saison : archive et remet le pass à zéro', async () => {
    for (let i = 0; i < 3; i++) await eco.onBattle(G, ALICE, `s${i}`, true, true);
    now = seasonAt(T0).endsAt + HOUR;
    const out = await eco.onBattle(G, ALICE, 'next', true, true);
    assert.ok(out.notifications.some((n) => n.kind === 'new_season'));
    const s = await eco.state(G, ALICE);
    assert.equal(s.season.id, 2);
    assert.equal(s.season.history[0].id, 1);
  });

  it('pass de saison : un palier se récupère une fois', async () => {
    await patch(ALICE, (p) => (p.season.points = ECONOMY.seasons.pointsPerTier * 2 + 50));
    await eco.claimSeasonTier(G, ALICE, 2);
    await assert.rejects(eco.claimSeasonTier(G, ALICE, 2), /déjà/);
    await assert.rejects(eco.claimSeasonTier(G, ALICE, 3), /pas encore/);
  });
});

describe('cartes', () => {
  async function seed(n: number, over: Partial<Card>) {
    const out: Card[] = [];
    for (let i = 0; i < n; i++) {
      const c = card(over);
      await store.saveCard(c);
      out.push(c);
    }
    return out;
  }

  it('fusion : 3 Communes de la même personne -> 1 Peu commune', async () => {
    const cs = await seed(3, { nickname: 'Inès' });
    cs[1].xp = 200;
    await store.saveCard(cs[1]);
    const out = await eco.fuse(G, ALICE, cs.map((c) => c.id));
    assert.equal(out.data.card.rarity, 'peu-commune');
    assert.equal(out.data.card.id, cs[1].id);
    assert.equal(out.data.card.xp, 200);
    assert.ok(out.data.card.stats.pv > 100);
    assert.equal(store.cards.size, 1);
    const p = (await store.loadProfile(G, ALICE))!;
    assert.ok(p.ledger.some((l) => l.reason === 'Fusion' && l.delta === -ECONOMY.cards.fusion.coins.commune));
    assert.equal(p.counters.fusions, 1);
  });

  it('fusion de 3 inconnus du même type', async () => {
    const cs = await seed(3, { nickname: '', subjectKind: 'inconnu' } as Partial<Card>);
    const out = await eco.fuse(G, ALICE, cs.map((c) => c.id));
    assert.equal(out.data.card.rarity, 'peu-commune');
    const mixed = await seed(2, { subjectKind: 'inconnu' } as Partial<Card>);
    const [other] = await seed(1, { subjectKind: 'inconnu', type: 'Chaos' } as Partial<Card>);
    await assert.rejects(eco.fuse(G, ALICE, [...mixed, other].map((c) => c.id)), /même type/);
  });

  it('fusion refusée si personnes ou raretés différentes', async () => {
    const a = await seed(2, { nickname: 'Inès' });
    const [b] = await seed(1, { nickname: 'Hugo' });
    await assert.rejects(eco.fuse(G, ALICE, [...a, b].map((c) => c.id)), /même personne, ou 3 inconnus/);
    const [c] = await seed(1, { nickname: 'Inès', rarity: 'rare' });
    await assert.rejects(eco.fuse(G, ALICE, [...a, c].map((x) => x.id)), /même rareté/);
    assert.equal(store.coins.get(`${G}:${ALICE}`), 100);
  });

  it('évolution : niveau requis, éclats et jetons', async () => {
    store.coins.set(`${G}:${ALICE}`, 1000);
    const [c] = await seed(1, {});
    await assert.rejects(eco.evolve(G, ALICE, c.id), /niveau 10/);
    c.xp = 81 * 25; // niveau 10 dans la base
    await store.saveCard(c);
    await assert.rejects(eco.evolve(G, ALICE, c.id), /éclats/);
    const [r] = await seed(1, { rarity: 'legendaire' });
    await eco.recycle(G, ALICE, r.id); // +200 éclats, +100 jetons
    const out = await eco.evolve(G, ALICE, c.id);
    assert.equal(out.data.card.stage, 1);
    assert.equal(out.data.card.stats.atk, 56);
  });
});
