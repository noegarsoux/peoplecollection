import { ECONOMY as C } from './config';
import { pickWeighted, seededRandom } from './rng';
import { rarityIndex, rarityOf } from '@/lib/game';
import type { GameEvent, QuestInstance, QuestKind, Rarity, Reward } from './types';

/** Contexte calculé par le moteur pour chaque événement. */
export interface EventContext {
  soiree: boolean;
  afterHours: boolean;
  newPerson: boolean;
  stranger: boolean;
}

export interface QuestTemplate {
  id: string;
  kind: QuestKind;
  /** Texte affiché, `{n}` est remplacé par l'objectif. */
  label: string;
  targets: readonly number[];
  weight: number;
  /** Récompense pour un objectif donné. */
  reward: (target: number) => Reward;
  /** Incrément de progression pour cet événement (0 si non concerné). */
  progress: (e: GameEvent, ctx: EventContext) => number;
}

const atLeast = (r: Rarity, min: Rarity) => rarityIndex(r) >= rarityIndex(min);
const daily = (coins: number, xp: number, sp = 25): Reward => ({ coins, xp, seasonPoints: sp });

export const QUEST_TEMPLATES: readonly QuestTemplate[] = [
  // ---------- Quotidiennes ----------
  {
    id: 'd_strangers', kind: 'daily', label: 'Capture {n} inconnus dans la rue', targets: [2, 3], weight: 14,
    reward: (n) => daily(25 * n, 40 * n, 30),
    progress: (e, c) => (e.type === 'card.captured' && c.stranger ? 1 : 0),
  },
  {
    id: 'd_capture', kind: 'daily', label: 'Capture {n} personnes', targets: [2, 3], weight: 10,
    reward: (n) => daily(20 * n, 30 * n),
    progress: (e) => (e.type === 'card.captured' ? 1 : 0),
  },
  {
    id: 'd_new_face', kind: 'daily', label: 'Capture un pote pas encore dans ta collection', targets: [1], weight: 3,
    reward: () => daily(60, 80, 30),
    progress: (e, c) => (e.type === 'card.captured' && c.newPerson ? 1 : 0),
  },
  {
    id: 'd_soiree', kind: 'daily', label: 'Capture {n} personnes en mode soirée (21h-5h)', targets: [2, 3], weight: 5,
    reward: (n) => daily(30 * n, 40 * n, 30),
    progress: (e, c) => (e.type === 'card.captured' && c.soiree ? 1 : 0),
  },
  {
    id: 'd_battle_play', kind: 'daily', label: 'Joue {n} combats', targets: [2, 3], weight: 8,
    reward: (n) => daily(15 * n, 25 * n),
    progress: (e) => (e.type === 'battle.finished' ? 1 : 0),
  },
  {
    id: 'd_battle_win', kind: 'daily', label: 'Gagne {n} combats', targets: [1, 2], weight: 7,
    reward: (n) => daily(35 * n, 50 * n, 25),
    progress: (e) => (e.type === 'battle.finished' && e.won ? 1 : 0),
  },
  {
    id: 'd_trade', kind: 'daily', label: 'Fais un échange avec un pote', targets: [1], weight: 4,
    reward: () => daily(50, 60, 25),
    progress: (e) => (e.type === 'trade.completed' ? 1 : 0),
  },
  {
    id: 'd_get_captured', kind: 'daily', label: 'Fais-toi capturer par un pote', targets: [1], weight: 3,
    reward: () => daily(40, 50, 25),
    progress: (e) => (e.type === 'player.captured' ? 1 : 0),
  },
  {
    id: 'd_rare', kind: 'daily', label: 'Obtiens une carte Rare ou mieux', targets: [1], weight: 4,
    reward: () => daily(75, 80, 30),
    progress: (e) => (e.type === 'card.captured' && atLeast(e.rarity, 'rare') ? 1 : 0),
  },

  {
    id: 'd_funny', kind: 'daily', label: 'Reçois un vote « la plus drôle »', targets: [1], weight: 3,
    reward: () => daily(40, 50, 25),
    progress: (e) => (e.type === 'external' && e.kind === 'vote.received' ? 1 : 0),
  },
  // Mini-jeux : quatre parties par jour au plus comptent ici (plafond côté src/minigames).
  {
    id: 'd_minigames', kind: 'daily', label: 'Joue {n} parties à L’Arrière-salle', targets: [2, 3], weight: 6,
    reward: (n) => daily(15 * n, 25 * n),
    progress: (e) => (e.type === 'external' && e.kind === 'minigame.played' ? 1 : 0),
  },
  {
    id: 'd_bet', kind: 'daily', label: 'Gagne un pari au Ring', targets: [1], weight: 3,
    reward: () => daily(40, 50, 25),
    progress: (e) => (e.type === 'external' && e.kind === 'bet.won' ? 1 : 0),
  },

  // ---------- Hebdomadaires ----------
  {
    id: 'w_strangers', kind: 'weekly', label: 'Capture {n} inconnus', targets: [10, 15], weight: 14,
    reward: (n) => ({ coins: 15 * n, xp: 30 * n, eclats: 3 * n, seasonPoints: 150 }),
    progress: (e, c) => (e.type === 'card.captured' && c.stranger ? 1 : 0),
  },
  {
    id: 'w_bounty', kind: 'weekly', label: 'Gagne {n} primes', targets: [1, 2], weight: 5,
    reward: (n) => ({ coins: 100 * n, xp: 80 * n, eclats: 15 * n, seasonPoints: 130 }),
    progress: (e) => (e.type === 'external' && e.kind === 'bounty.won' ? 1 : 0),
  },
  {
    id: 'w_capture', kind: 'weekly', label: 'Capture {n} personnes', targets: [12, 18], weight: 10,
    reward: (n) => ({ coins: 15 * n, xp: 25 * n, eclats: 2 * n, seasonPoints: 120 }),
    progress: (e) => (e.type === 'card.captured' ? 1 : 0),
  },
  {
    id: 'w_new_faces', kind: 'weekly', label: 'Capture {n} potes pas encore dans ta collection', targets: [2, 3], weight: 3,
    reward: (n) => ({ coins: 40 * n, xp: 60 * n, eclats: 10 * n, seasonPoints: 150 }),
    progress: (e, c) => (e.type === 'card.captured' && c.newPerson ? 1 : 0),
  },
  {
    id: 'w_wins', kind: 'weekly', label: 'Gagne {n} combats', targets: [8, 12], weight: 9,
    reward: (n) => ({ coins: 20 * n, xp: 35 * n, eclats: 3 * n, seasonPoints: 130 }),
    progress: (e) => (e.type === 'battle.finished' && e.won ? 1 : 0),
  },
  {
    id: 'w_trades', kind: 'weekly', label: 'Fais {n} échanges', targets: [3, 5], weight: 6,
    reward: (n) => ({ coins: 50 * n, xp: 60 * n, eclats: 8 * n, seasonPoints: 120 }),
    progress: (e) => (e.type === 'trade.completed' ? 1 : 0),
  },
  {
    id: 'w_fuse_evolve', kind: 'weekly', label: 'Fusionne ou fais évoluer {n} cartes', targets: [1, 2], weight: 6,
    reward: (n) => ({ coins: 125 * n, xp: 120 * n, eclats: 25 * n, seasonPoints: 150 }),
    progress: (e) => (e.type === 'card.fused' || e.type === 'card.evolved' ? 1 : 0),
  },
  {
    id: 'w_epic', kind: 'weekly', label: `Obtiens ${rarityOf('epique').a} ou mieux`, targets: [1], weight: 5,
    reward: () => ({ coins: 200, xp: 200, eclats: 40, seasonPoints: 150 }),
    progress: (e) => (e.type === 'card.captured' && atLeast(e.rarity, 'epique') ? 1 : 0),
  },
  {
    id: 'w_minigames', kind: 'weekly', label: 'Joue {n} parties à L’Arrière-salle', targets: [10, 15], weight: 5,
    reward: (n) => ({ coins: 10 * n, xp: 20 * n, eclats: 2 * n, seasonPoints: 110 }),
    progress: (e) => (e.type === 'external' && e.kind === 'minigame.played' ? 1 : 0),
  },
  {
    id: 'w_big_night', kind: 'weekly', label: 'Capture {n} personnes en une seule soirée', targets: [4], weight: 4,
    reward: () => ({ coins: 175, xp: 200, films: 2, seasonPoints: 150 }),
    // Progression gérée à part par le moteur (meilleure nuit de la semaine).
    progress: () => 0,
  },
];

const byId = new Map(QUEST_TEMPLATES.map((t) => [t.id, t]));
export const questTemplate = (id: string) => byId.get(id);

export function questLabel(q: QuestInstance): string {
  return (byId.get(q.templateId)?.label ?? q.templateId).replace('{n}', String(q.target));
}

function instantiate(t: QuestTemplate, rand: () => number, periodKey: string, slot: number): QuestInstance {
  const target = t.targets[Math.floor(rand() * t.targets.length)];
  return { id: `${periodKey}:${slot}:${t.id}`, templateId: t.id, kind: t.kind, target, progress: 0, claimed: false, reward: t.reward(target) };
}

/** Tire les quêtes d'une période de façon déterministe (même joueur + même jour = mêmes quêtes). */
export function rollQuests(playerId: string, kind: QuestKind, periodKey: string, exclude: string[] = [], salt = ''): QuestInstance[] {
  const count = kind === 'daily' ? C.quests.dailyCount : C.quests.weeklyCount;
  const rand = seededRandom(`${playerId}|${kind}|${periodKey}|${salt}`);
  const pool = QUEST_TEMPLATES.filter((t) => t.kind === kind && !exclude.includes(t.id));
  return pickWeighted(pool, count, rand).map((t, i) => instantiate(t, rand, periodKey, i));
}

/** Remplace une quête par une autre de même type, absente de la liste actuelle. */
export function rerollOne(playerId: string, current: QuestInstance[], questId: string, periodKey: string, salt: string): QuestInstance[] {
  const idx = current.findIndex((q) => q.id === questId);
  if (idx < 0) throw new Error('Quête introuvable');
  const q = current[idx];
  const rand = seededRandom(`${playerId}|reroll|${questId}|${salt}`);
  const exclude = current.map((c) => c.templateId);
  const pool = QUEST_TEMPLATES.filter((t) => t.kind === q.kind && !exclude.includes(t.id));
  if (pool.length === 0) throw new Error('Aucune autre quête disponible');
  const [t] = pickWeighted(pool, 1, rand);
  const next = [...current];
  next[idx] = instantiate(t, rand, `${periodKey}r${salt}`, idx);
  return next;
}
