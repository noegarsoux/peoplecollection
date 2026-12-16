/**
 * Simule une saison complète (42 jours) pour un groupe de 6 potes avec des profils de jeu différents.
 * Sert à régler `src/economy/config.ts`.  Lancer : npm run sim:economy
 */
import { type Card, rng, rollRarity } from '@/lib/game';
import { fusionKey } from '@/src/economy/cards';
import { personKeyOf } from '@/src/economy/engine';
import { seasonAt } from '@/src/economy/seasons';
import { EconomyService } from '@/src/economy/service';
import { MemoryEconomyStore } from '@/src/economy/store';

const G = 'sim';
const HOUR = 3_600_000;
const rand = rng(42);
const store = new MemoryEconomyStore();
let now = seasonAt(Date.UTC(2026, 11, 1)).startsAt + HOUR;
const eco = new EconomyService(store, () => now);

const PROFILES = [
  { name: 'Occasionnel', days: 0.45, captures: 2, battles: 2, trades: 0.05, soiree: 0.2 },
  { name: 'Régulier', days: 0.75, captures: 4, battles: 5, trades: 0.2, soiree: 0.3 },
  { name: 'Régulier bis', days: 0.75, captures: 4, battles: 5, trades: 0.2, soiree: 0.3 },
  { name: 'Fêtard', days: 0.4, captures: 9, battles: 1, trades: 0.1, soiree: 0.9 },
  { name: 'Compétiteur', days: 0.9, captures: 3, battles: 12, trades: 0.3, soiree: 0.1 },
  { name: 'Acharné', days: 1, captures: 10, battles: 10, trades: 0.5, soiree: 0.4 },
];
const FRIENDS = ['Léo', 'Inès', 'Hugo', 'Sarah', 'Nico', 'Jade', 'Tom', 'Lina', 'Max', 'Zoé', 'Yanis', 'Emma', 'Paul', 'Chloé', 'Sam', 'Lou', 'Malik', 'Nina', 'Théo', 'Rose'];
const stats = PROFILES.map(() => ({ rarities: {} as Record<string, number>, pity: 0, scarcity: 0, refused: 0, fusions: 0, spent: 0 }));
for (const p of PROFILES) store.coins.set(`${G}:${p.name}`, 100);
let serial = 0;
/** Aura renvoyée par l'IA (1-10) : on suppose une courbe en cloche centrée sur 5. */
const aura = () => Math.max(1, Math.min(10, (rand() + rand() + rand()) / 3 * 9 + 1));

async function tryCapture(i: number) {
  const uid = PROFILES[i].name;
  const nickname = FRIENDS[Math.floor(rand() * FRIENDS.length)];
  const inconnu = rand() < 0.7; // le cœur du jeu : la chasse aux inconnus
  const c: Card & { subjectKind: string } = {
    subjectKind: inconnu ? 'inconnu' : 'pote',
    id: `c${++serial}`, groupId: G, ownerId: uid, creatorId: uid, subjectUserId: null, nickname, title: '', type: 'Ambianceur' as Card['type'],
    rarity: rollRarity(aura(), rand), holo: rand() < 0.06, stats: { pv: 100, atk: 50, def: 40, vit: 30 }, abilities: [], flavor: '', traits: [],
    serial, xp: 0, wins: 0, losses: 0, photo: null, aiSource: 'secours', createdAt: now,
  };
  try {
    const pre = await eco.precheckCapture(G, uid, { personKey: personKeyOf(c), nickname, baseFilms: 1 });
    const r = await eco.resolveRarity(G, uid, c.rarity);
    stats[i].pity += r.notifications.filter((n) => n.kind === 'pity').length;
    stats[i].scarcity += r.notifications.filter((n) => n.kind === 'scarcity').length;
    c.rarity = r.rarity;
    await store.saveCard(c);
    await eco.onCapture(G, uid, c, pre);
    stats[i].rarities[c.rarity] = (stats[i].rarities[c.rarity] ?? 0) + 1;
  } catch {
    stats[i].refused++;
  }
}

async function tryFusions(i: number) {
  const uid = PROFILES[i].name;
  const mine = [...store.cards.values()].filter((c) => c.ownerId === uid);
  const groups = new Map<string, typeof mine>();
  for (const c of mine) {
    const k = fusionKey(c) + '|' + c.rarity;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  for (const g of groups.values()) {
    if (g.length >= 3) {
      try {
        await eco.fuse(G, uid, g.slice(0, 3).map((c) => c.id));
        stats[i].fusions++;
      } catch {}
    }
  }
}

async function claimAll(uid: string) {
  const s = await eco.state(G, uid);
  for (const q of [...s.quests.daily, ...s.quests.weekly]) if (q.progress >= q.target && !q.claimed) await eco.claimQuest(G, uid, q.id);
  for (const t of s.season.tiers) if (t.unlocked && !t.claimed) await eco.claimSeasonTier(G, uid, t.tier);
}

for (let day = 0; day < 42; day++) {
  const dayStart = now;
  for (let i = 0; i < PROFILES.length; i++) {
    const P = PROFILES[i];
    if (rand() > P.days) continue;
    now = dayStart + (rand() < P.soiree ? 14 : 4) * HOUR; // 22h ou 12h
    await eco.checkin(G, P.name);
    for (let k = 0; k < P.captures; k++) {
      now += 20 * 60_000;
      await tryCapture(i);
    }
    for (let k = 0; k < P.battles; k++) {
      now += 5 * 60_000;
      await eco.onBattle(G, P.name, `b${day}-${i}-${k}`, rand() < 0.5, rand() < 0.5);
    }
    if (rand() < P.trades) await eco.onTrade(G, P.name, `t${day}-${i}`);
    await tryFusions(i);
    await claimAll(P.name);
  }
  now = dayStart + 24 * HOUR;
}

now -= 12 * HOUR;
console.log(`\nSaison simulée : ${seasonAt(now).name} (42 jours, groupe de ${PROFILES.length})\n`);
const rows = [];
for (let i = 0; i < PROFILES.length; i++) {
  const uid = PROFILES[i].name;
  const s = await eco.state(G, uid);
  const p = (await store.loadProfile(G, uid))!;
  rows.push({
    profil: uid,
    niveau: s.level.level,
    palier: `${s.season.tier}/${s.season.maxTier}`,
    'jetons gagnés': p.counters.coinsEarned ?? 0,
    éclats: s.eclats,
    captures: p.counters.captures ?? 0,
    refusées: stats[i].refused,
    'C/PC/R/É/L/M': ['commune', 'peu-commune', 'rare', 'epique', 'legendaire', 'mythique'].map((r) => stats[i].rarities[r] ?? 0).join('/'),
    pitié: stats[i].pity,
    fusions: stats[i].fusions,
    succès: Object.keys(p.achievements).length,
    série: s.streak.best,
  });
}
console.table(rows);
const s = await eco.state(G, PROFILES[0].name);
console.log(`Légendaires du groupe : ${s.season.scarcity.legendaire.used}/${s.season.scarcity.legendaire.cap}, Mythique : ${s.season.scarcity.mythique.used}/${s.season.scarcity.mythique.cap}`);
console.log(`Fil du groupe : ${store.feedLog.length} annonces, ex. :`);
for (const f of store.feedLog.slice(0, 6)) console.log('  ' + f.text);
