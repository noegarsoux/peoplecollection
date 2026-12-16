/**
 * Moteur pur de l'économie : aucune I/O, que des fonctions sur PlayerProgress.
 * Tout ce qui touche Redis ou Member.coins vit dans `service.ts`.
 */
import { rarityIndex, RARITIES } from '@/lib/game';
import { achievementReward, newlyReached } from './achievements';
import { ECONOMY as C } from './config';
import { levelForXp, levelReward } from './levels';
import { questLabel, questTemplate, rerollOne, rollQuests, type EventContext } from './quests';
import { seasonAt, seasonInfo, seasonTierReward, tierForPoints } from './seasons';
import { daysBetween, gameDayKey, gameWeekKey, isAfterHours, isSoiree, MINUTE } from './time';
import type { CounterKey, EngineResult, ExternalKind, GameEvent, Notification, PlayerProgress, Rarity, Reward } from './types';

export class EconomyError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'EconomyError';
  }
}

const inc = (p: PlayerProgress, k: keyof PlayerProgress['counters'], n = 1) => {
  p.counters[k] = (p.counters[k] ?? 0) + n;
  return p.counters[k]!;
};
const maxc = (p: PlayerProgress, k: keyof PlayerProgress['counters'], v: number) => {
  p.counters[k] = Math.max(p.counters[k] ?? 0, v);
};

/** Événements venus des autres modules : le compteur à vie qu'ils nourrissent et la ligne du journal. */
const EXTERNAL: Record<ExternalKind, { counter: CounterKey; reason: string }> = {
  'bounty.won': { counter: 'bountiesWon', reason: 'Prime gagnée' },
  'vote.received': { counter: 'funnyVotes', reason: 'Vote de drôlerie' },
  'potedex.completed': { counter: 'potedexCompleted', reason: 'Potédex complété' },
  'collection.tier': { counter: 'collectionTiers', reason: 'Palier de collection' },
  'goal.completed': { counter: 'groupGoals', reason: 'Objectif de groupe' },
  'minigame.played': { counter: 'minigamesPlayed', reason: 'Partie à L’Arrière-salle' },
  'quiz.perfect': { counter: 'quizPerfects', reason: 'Sans-faute au quiz' },
  'bet.won': { counter: 'betsWon', reason: 'Pari gagné au Ring' },
  'arena.perfect': { counter: 'arenaPerfects', reason: 'Arène sans défaite' },
  'tournament.won': { counter: 'tournamentsWon', reason: 'Tournoi gagné' },
};

export type SubjectKind = 'pote' | 'inconnu';

/**
 * Identifie la personne photographiée : le joueur si c'est un membre, sinon le surnom normalisé.
 * `null` pour un·e inconnu·e : chaque inconnu est unique, pas de limite « même personne ».
 */
export function personKeyOf(card: { subjectUserId?: string | null; nickname?: string | null; subjectKind?: SubjectKind | string | null }): string | null {
  if (card.subjectKind === 'inconnu') return null;
  if (card.subjectUserId) return `u:${card.subjectUserId}`;
  if (!card.nickname) return null;
  return `n:${card.nickname.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
}

export function newProfile(groupId: string, playerId: string, now: number): PlayerProgress {
  const day = gameDayKey(now);
  const week = gameWeekKey(now);
  return {
    schema: 1,
    groupId,
    playerId,
    version: 0,
    createdAt: now,
    updatedAt: now,
    xp: 0,
    level: 1,
    eclats: 0,
    ledger: [],
    counters: {},
    people: {},
    captures: {
      dayKey: day,
      capturesToday: 0,
      filmsBoughtToday: 0,
      bonusFilms: 0,
      pity: { sinceEpic: 0, sinceLegendary: 0 },
      lastCaptureOf: {},
      week: { key: week, perPerson: {} },
      night: { key: day, count: 0 },
    },
    quests: { dayKey: day, weekKey: week, daily: rollQuests(playerId, 'daily', day), weekly: rollQuests(playerId, 'weekly', week), rerollsToday: 0 },
    streak: { current: 0, best: 0, lastDayKey: null },
    achievements: {},
    season: { id: seasonAt(now).id, points: 0, claimedTiers: [] },
    seasonHistory: [],
    titles: [],
    activeTitle: null,
    pendingCoins: 0,
    processedEventIds: [],
  };
}

/** Passage de journée, de semaine ou de saison. À appeler avant toute lecture. */
export function refresh(p: PlayerProgress, now: number): Notification[] {
  const notes: Notification[] = [];
  const day = gameDayKey(now);
  const week = gameWeekKey(now);
  if (p.captures.dayKey !== day) {
    p.captures.dayKey = day;
    p.captures.capturesToday = 0;
    p.captures.filmsBoughtToday = 0;
  }
  if (p.captures.week.key !== week) p.captures.week = { key: week, perPerson: {} };
  if (p.captures.night.key !== day) p.captures.night = { key: day, count: 0 };
  // On oublie les cooldowns expirés pour garder le profil léger.
  const cd = C.captures.samePersonCooldownMinutes * MINUTE;
  for (const [k, t] of Object.entries(p.captures.lastCaptureOf)) if (now - t > cd) delete p.captures.lastCaptureOf[k];

  if (p.quests.dayKey !== day) {
    p.quests.dayKey = day;
    p.quests.daily = rollQuests(p.playerId, 'daily', day);
    p.quests.rerollsToday = 0;
  }
  if (p.quests.weekKey !== week) {
    p.quests.weekKey = week;
    p.quests.weekly = rollQuests(p.playerId, 'weekly', week);
  }
  const season = seasonAt(now);
  if (p.season.id !== season.id) {
    const previousTier = tierForPoints(p.season.points);
    p.seasonHistory.unshift({ id: p.season.id, points: p.season.points, tier: previousTier });
    p.seasonHistory = p.seasonHistory.slice(0, 12);
    p.season = { id: season.id, points: 0, claimedTiers: [] };
    notes.push({ kind: 'new_season', seasonId: season.id, name: season.name, previousTier });
  }
  return notes;
}

function log(p: PlayerProgress, currency: 'coins' | 'eclats', delta: number, reason: string, at: number) {
  p.ledger.unshift({ at, currency, delta, reason });
  if (p.ledger.length > C.ledgerSize) p.ledger.length = C.ledgerSize;
}

/** Applique une récompense. Les jetons vont dans `pendingCoins` (versés dans Member.coins par le service). */
export function grant(p: PlayerProgress, reward: Reward, reason: string, at: number, notes: Notification[]): void {
  if (reward.coins) {
    p.pendingCoins += reward.coins;
    inc(p, 'coinsEarned', reward.coins);
    log(p, 'coins', reward.coins, reason, at);
  }
  if (reward.eclats) {
    p.eclats += reward.eclats;
    log(p, 'eclats', reward.eclats, reason, at);
  }
  if (reward.films) p.captures.bonusFilms = Math.min(C.captures.maxBonusFilms, p.captures.bonusFilms + reward.films);
  if (reward.title && !p.titles.includes(reward.title)) p.titles.push(reward.title);
  if (reward.seasonPoints) {
    const before = tierForPoints(p.season.points);
    p.season.points += reward.seasonPoints;
    const after = tierForPoints(p.season.points);
    for (let t = before + 1; t <= after; t++) notes.push({ kind: 'season_tier', tier: t });
  }
  if (reward.xp) {
    p.xp += Math.round(reward.xp);
    const next = levelForXp(p.xp);
    while (p.level < next) {
      p.level++;
      const r = levelReward(p.level);
      notes.push({ kind: 'level_up', level: p.level, reward: r });
      grant(p, r, `Niveau ${p.level}`, at, notes);
    }
  }
}

export function debitEclats(p: PlayerProgress, amount: number, reason: string, at: number) {
  if (amount <= 0) return;
  if (p.eclats < amount) throw new EconomyError(400, `Il te faut ${amount} éclats (tu en as ${p.eclats}).`);
  p.eclats -= amount;
  log(p, 'eclats', -amount, reason, at);
}

export function logCoinsSpent(p: PlayerProgress, amount: number, reason: string, at: number) {
  log(p, 'coins', -amount, reason, at);
}

// ---------------------------------------------------------------------------
// Captures : quotas et garanties

export type CaptureCheck =
  | { ok: true; useBonusFilm: boolean }
  | { ok: false; status: number; reason: string };

const fmtDelay = (ms: number) => {
  const m = Math.ceil(ms / MINUTE);
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`;
};

/** Vérifie les limites personnelles avant de lancer l'IA (pour ne pas la payer pour rien). */
export function checkCapture(p: PlayerProgress, personKey: string | null, nickname: string, baseFilms: number, now: number): CaptureCheck {
  refresh(p, now);
  const c = p.captures;
  if (c.capturesToday >= C.captures.dailyCap)
    return { ok: false, status: 429, reason: `Tu as fait tes ${C.captures.dailyCap} captures du jour. La journée de jeu repart à 6h !` };
  const last = personKey ? c.lastCaptureOf[personKey] : undefined;
  const cd = C.captures.samePersonCooldownMinutes * MINUTE;
  if (personKey && last && now - last < cd)
    return { ok: false, status: 429, reason: `Tu viens déjà de capturer ${nickname}. Réessaie dans ${fmtDelay(cd - (now - last))}.` };
  if (personKey && (c.week.perPerson[personKey] ?? 0) >= C.captures.samePersonWeeklyCap)
    return { ok: false, status: 429, reason: `Tu as déjà ${C.captures.samePersonWeeklyCap} cartes de ${nickname} cette semaine. Va chasser d'autres têtes !` };
  if (baseFilms > 0) return { ok: true, useBonusFilm: false };
  if (c.bonusFilms > 0) return { ok: true, useBonusFilm: true };
  return { ok: false, status: 429, reason: 'Plus de pellicule ! Une photo revient toutes les 2 heures, ou achète une pellicule bonus.' };
}

export function consumeBonusFilm(p: PlayerProgress) {
  if (p.captures.bonusFilms <= 0) throw new EconomyError(429, 'Plus de pellicule bonus.');
  p.captures.bonusFilms--;
}

/**
 * Garantie anti-malchance : remonte la rareté tirée si le joueur attend depuis trop longtemps.
 * `legendaryAvailable` = false quand le groupe a épuisé ses Légendaires de la saison : la garantie
 * Légendaire attend alors la saison suivante au lieu de se déclencher à chaque capture.
 */
export function applyPity(p: PlayerProgress, rolled: Rarity, now: number, legendaryAvailable = true): { rarity: Rarity; note?: Notification } {
  const step = isSoiree(now) ? 2 : 1;
  const { sinceEpic, sinceLegendary } = p.captures.pity;
  const idx = rarityIndex(rolled);
  if (legendaryAvailable && idx < rarityIndex('legendaire') && sinceLegendary + step >= C.pity.legendaryAfter)
    return { rarity: 'legendaire', note: { kind: 'pity', from: rolled, to: 'legendaire' } };
  if (idx < rarityIndex('epique') && sinceEpic + step >= C.pity.epicAfter)
    return { rarity: 'epique', note: { kind: 'pity', from: rolled, to: 'epique' } };
  return { rarity: rolled };
}

export const lowerRarity = (r: Rarity): Rarity => RARITIES[Math.max(0, rarityIndex(r) - 1)].id;
export const higherRarity = (r: Rarity): Rarity => RARITIES[Math.min(RARITIES.length - 1, rarityIndex(r) + 1)].id;

// ---------------------------------------------------------------------------
// Événements

function seasonPoints(p: PlayerProgress, base: number, boosted: boolean): number {
  return boosted ? base * C.seasons.themeBoost : base;
}

export function processEvent(p: PlayerProgress, e: GameEvent): EngineResult {
  if (p.processedEventIds.includes(e.id)) return { profile: p, notifications: [], duplicate: true };
  const at = e.at;
  const notes = refresh(p, at);
  const boost = seasonAt(at).boost;
  const soiree = isSoiree(at);
  const ctx: EventContext = { soiree, afterHours: isAfterHours(at), newPerson: false, stranger: false };
  const reward: Reward = {};
  const X = C.xp;
  const SP = C.seasons.points;

  switch (e.type) {
    case 'card.captured': {
      const c = p.captures;
      const pk = e.personKey;
      ctx.stranger = !pk;
      ctx.newPerson = !!pk && !p.people[pk];
      if (pk) {
        p.people[pk] = (p.people[pk] ?? 0) + 1;
        maxc(p, 'maxCopiesOfOnePerson', p.people[pk]);
        c.lastCaptureOf[pk] = at;
        c.week.perPerson[pk] = (c.week.perPerson[pk] ?? 0) + 1;
      } else inc(p, 'strangersCaptured');
      inc(p, 'captures');
      if (soiree) inc(p, 'capturesSoiree');
      if (ctx.afterHours) inc(p, 'capturesAfterHours');
      if (e.isSelf) inc(p, 'selfCaptures');
      if (e.holo) inc(p, 'holosCaptured');
      p.counters.uniquePeople = Object.keys(p.people).length;
      const ri = rarityIndex(e.rarity);
      if (ri === rarityIndex('epique')) inc(p, 'epicsCaptured');
      if (ri === rarityIndex('legendaire')) inc(p, 'legendariesCaptured');
      if (ri === rarityIndex('mythique')) inc(p, 'mythicsCaptured');
      const step = soiree ? 2 : 1;
      c.pity.sinceEpic = ri >= rarityIndex('epique') ? 0 : c.pity.sinceEpic + step;
      c.pity.sinceLegendary = ri >= rarityIndex('legendaire') ? 0 : c.pity.sinceLegendary + step;
      c.capturesToday++;
      c.night.count++;
      maxc(p, 'bestNightCaptures', c.night.count);
      let xp = X.capture + X.captureRarityBonus[e.rarity] + (e.holo ? X.holoBonus : 0) + (ctx.newPerson ? X.newPerson : 0) + (ctx.stranger ? X.stranger : 0);
      if (soiree) {
        xp *= C.soiree.xpMultiplier;
        notes.push({ kind: 'soiree', multiplier: C.soiree.xpMultiplier });
      }
      reward.xp = xp;
      reward.seasonPoints =
        seasonPoints(p, SP.capture, boost === 'soiree' && soiree) + (ctx.stranger ? seasonPoints(p, SP.stranger, boost === 'newPerson') : 0) + (ctx.newPerson ? seasonPoints(p, SP.newPerson, boost === 'newPerson') : 0);
      break;
    }
    case 'player.captured':
      inc(p, 'timesCaptured');
      reward.xp = X.beingCaptured;
      break;
    case 'battle.finished': {
      inc(p, 'battlesPlayed');
      if (e.won) {
        inc(p, 'battlesWon');
        maxc(p, 'bestWinStreak', inc(p, 'winStreak'));
      } else p.counters.winStreak = 0;
      reward.xp = X.battlePlayed + (e.won ? X.battleWon : 0) + (e.pvp ? X.pvpBonus : 0);
      reward.seasonPoints = seasonPoints(p, SP.battlePlayed + (e.won ? SP.battleWon : 0), boost === 'battle');
      break;
    }
    case 'trade.completed':
      inc(p, 'trades');
      reward.xp = X.trade;
      reward.seasonPoints = seasonPoints(p, SP.trade, boost === 'trade');
      break;
    case 'card.fused':
      inc(p, 'fusions');
      reward.xp = X.fusion;
      reward.seasonPoints = SP.fusion;
      break;
    case 'card.evolved':
      inc(p, 'evolutions');
      reward.xp = X.evolution;
      reward.seasonPoints = SP.evolution;
      break;
    case 'card.recycled':
      inc(p, 'recycled');
      reward.xp = X.recycle;
      break;
    case 'external': {
      const about = EXTERNAL[e.kind];
      if (!about) break;
      inc(p, about.counter);
      reward.xp = X.external[e.kind] ?? 0;
      reward.seasonPoints = SP.external[e.kind] ?? 0;
      break;
    }
    case 'player.checkin': {
      const day = gameDayKey(at);
      const s = p.streak;
      if (s.lastDayKey === day) break;
      s.current = s.lastDayKey && daysBetween(s.lastDayKey, day) === 1 ? s.current + 1 : 1;
      s.best = Math.max(s.best, s.current);
      s.lastDayKey = day;
      maxc(p, 'bestLoginStreak', s.best);
      const sr = C.streak.reward(s.current);
      notes.push({ kind: 'streak', days: s.current, reward: sr });
      grant(p, sr, `Série de ${s.current} jour${s.current > 1 ? 's' : ''}`, at, notes);
      reward.xp = X.checkin;
      reward.seasonPoints = SP.checkin;
      break;
    }
  }

  grant(p, reward, eventReason(e), at, notes);
  advanceQuests(p, e, ctx, notes);
  unlockAchievements(p, at, notes);

  p.processedEventIds.push(e.id);
  if (p.processedEventIds.length > C.idempotencyWindow) p.processedEventIds.splice(0, p.processedEventIds.length - C.idempotencyWindow);
  p.updatedAt = Math.max(p.updatedAt, at);
  return { profile: p, notifications: notes, duplicate: false };
}

function eventReason(e: GameEvent): string {
  switch (e.type) {
    case 'card.captured': return 'Capture';
    case 'player.captured': return 'Capturé·e par un pote';
    case 'battle.finished': return e.won ? 'Victoire' : 'Combat';
    case 'trade.completed': return 'Échange';
    case 'card.fused': return 'Fusion';
    case 'card.evolved': return 'Évolution';
    case 'card.recycled': return 'Carte libérée';
    case 'player.checkin': return 'Connexion du jour';
    case 'external': return EXTERNAL[e.kind]?.reason ?? 'Bonus';
  }
}

function advanceQuests(p: PlayerProgress, e: GameEvent, ctx: EventContext, notes: Notification[]) {
  for (const q of [...p.quests.daily, ...p.quests.weekly]) {
    if (q.claimed || q.progress >= q.target) continue;
    const t = questTemplate(q.templateId);
    if (!t) continue;
    const before = q.progress;
    if (q.templateId === 'w_big_night') q.progress = Math.max(q.progress, p.captures.night.count);
    else q.progress += t.progress(e, ctx);
    q.progress = Math.min(q.progress, q.target);
    if (before < q.target && q.progress >= q.target) notes.push({ kind: 'quest_completed', questId: q.id, label: questLabel(q) });
  }
}

function unlockAchievements(p: PlayerProgress, at: number, notes: Notification[]) {
  // Un succès peut en débloquer un autre (XP -> niveau -> succès "Expérience") : on boucle.
  for (let guard = 0; guard < 6; guard++) {
    const reached = newlyReached(p);
    if (!reached.length) return;
    for (const { def, tier } of reached) {
      p.achievements[def.id] = tier;
      const r = achievementReward(def, tier);
      notes.push({ kind: 'achievement', achievementId: def.id, name: def.name, tier, reward: r });
      grant(p, r, `Succès ${def.name}`, at, notes);
    }
  }
}

// ---------------------------------------------------------------------------
// Actions du joueur (pures). Le coût en jetons est renvoyé, le service le débite de Member.coins.

export function claimQuest(p: PlayerProgress, questId: string, now: number): { notes: Notification[]; reward: Reward } {
  const notes = refresh(p, now);
  const q = [...p.quests.daily, ...p.quests.weekly].find((x) => x.id === questId);
  if (!q) throw new EconomyError(404, 'Quête introuvable (elle a peut-être expiré).');
  if (q.claimed) throw new EconomyError(400, 'Récompense déjà récupérée.');
  if (q.progress < q.target) throw new EconomyError(400, 'Quête pas encore terminée.');
  q.claimed = true;
  inc(p, 'questsCompleted');
  grant(p, q.reward, `Quête : ${questLabel(q)}`, now, notes);
  unlockAchievements(p, now, notes);
  return { notes, reward: q.reward };
}

export function rerollQuest(p: PlayerProgress, questId: string, now: number): { coinCost: number } {
  refresh(p, now);
  const q = p.quests.daily.find((x) => x.id === questId);
  if (!q) throw new EconomyError(400, 'Seules les quêtes du jour peuvent être changées.');
  if (q.claimed || q.progress >= q.target) throw new EconomyError(400, 'Cette quête est déjà terminée.');
  const coinCost = p.quests.rerollsToday < C.quests.freeRerollsPerDay ? 0 : C.quests.rerollPrice;
  p.quests.daily = rerollOne(p.playerId, p.quests.daily, questId, p.quests.dayKey, String(p.quests.rerollsToday + 1));
  p.quests.rerollsToday++;
  if (coinCost) logCoinsSpent(p, coinCost, 'Changer une quête', now);
  return { coinCost };
}

export function claimSeasonTier(p: PlayerProgress, tier: number, now: number): { notes: Notification[]; reward: Reward } {
  const notes = refresh(p, now);
  if (!Number.isInteger(tier) || tier < 1 || tier > C.seasons.tiers) throw new EconomyError(400, 'Palier inconnu.');
  if (tierForPoints(p.season.points) < tier) throw new EconomyError(400, 'Palier pas encore atteint.');
  if (p.season.claimedTiers.includes(tier)) throw new EconomyError(400, 'Palier déjà récupéré.');
  p.season.claimedTiers.push(tier);
  // Les points du pass ne redonnent pas de points de saison.
  const { seasonPoints: _sp, ...reward } = seasonTierReward(p.season.id, tier);
  grant(p, reward, `Pass ${seasonInfo(p.season.id).name} · palier ${tier}`, now, notes);
  return { notes, reward };
}

export function buyFilm(p: PlayerProgress, now: number): { coinCost: number } {
  refresh(p, now);
  if (p.captures.filmsBoughtToday >= C.captures.maxFilmsBoughtPerDay)
    throw new EconomyError(429, `Maximum ${C.captures.maxFilmsBoughtPerDay} pellicules achetées par jour.`);
  if (p.captures.bonusFilms >= C.captures.maxBonusFilms) throw new EconomyError(400, 'Ta réserve de pellicules bonus est pleine.');
  p.captures.filmsBoughtToday++;
  p.captures.bonusFilms++;
  logCoinsSpent(p, C.captures.filmPrice, 'Pellicule bonus', now);
  return { coinCost: C.captures.filmPrice };
}

export function setTitle(p: PlayerProgress, title: string | null) {
  if (title !== null && !p.titles.includes(title)) throw new EconomyError(400, 'Titre pas encore débloqué.');
  p.activeTitle = title;
}
