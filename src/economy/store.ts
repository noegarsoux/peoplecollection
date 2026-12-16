import type { EcoCard } from './cards';
import type { PlayerProgress, Rarity } from './types';

/** Tout ce dont le service a besoin côté stockage. Implémenté pour Redis et en mémoire (tests). */
export interface EconomyStore {
  loadProfile(groupId: string, playerId: string): Promise<PlayerProgress | null>;
  /** Écriture conditionnelle : échoue (false) si quelqu'un a écrit entre-temps. */
  saveProfile(p: PlayerProgress, expectedVersion: number): Promise<boolean>;

  /** Ajoute (ou retire si négatif) des jetons à Member.coins. false si solde insuffisant ou membre absent. */
  addCoins(groupId: string, playerId: string, delta: number): Promise<boolean>;
  getCoins(groupId: string, playerId: string): Promise<number | null>;

  /** Réserve une place de rareté limitée pour la saison. false si le quota du groupe est atteint. */
  reserveRarity(groupId: string, seasonId: number, rarity: Rarity, cap: number): Promise<boolean>;
  rarityCount(groupId: string, seasonId: number, rarity: Rarity): Promise<number>;

  addSeasonPoints(groupId: string, seasonId: number, playerId: string, delta: number): Promise<void>;
  leaderboard(groupId: string, seasonId: number, limit: number): Promise<{ playerId: string; points: number }[]>;

  getCard(cardId: string): Promise<EcoCard | null>;
  saveCard(card: EcoCard): Promise<void>;
  /** Retire une carte du jeu (photo, collection, équipes, échanges en attente). */
  retireCard(card: EcoCard): Promise<void>;

  /** Message dans le fil d'actualité du groupe. */
  feed(groupId: string, kind: string, text: string, cardId?: string): Promise<void>;
}

/** Implémentation en mémoire pour les tests et la simulation. */
export class MemoryEconomyStore implements EconomyStore {
  profiles = new Map<string, PlayerProgress>();
  coins = new Map<string, number>();
  counters = new Map<string, number>();
  boards = new Map<string, Map<string, number>>();
  cards = new Map<string, EcoCard>();
  feedLog: { groupId: string; kind: string; text: string }[] = [];

  private k = (g: string, p: string) => `${g}:${p}`;

  async loadProfile(g: string, p: string) {
    const v = this.profiles.get(this.k(g, p));
    return v ? structuredClone(v) : null;
  }
  async saveProfile(p: PlayerProgress, expected: number) {
    const cur = this.profiles.get(this.k(p.groupId, p.playerId));
    if ((cur?.version ?? 0) !== expected) return false;
    this.profiles.set(this.k(p.groupId, p.playerId), structuredClone(p));
    return true;
  }
  async addCoins(g: string, p: string, delta: number) {
    const cur = this.coins.get(this.k(g, p));
    if (cur === undefined || cur + delta < 0) return false;
    this.coins.set(this.k(g, p), cur + delta);
    return true;
  }
  async getCoins(g: string, p: string) {
    return this.coins.get(this.k(g, p)) ?? null;
  }
  async reserveRarity(g: string, s: number, r: Rarity, cap: number) {
    const key = `${g}:${s}:${r}`;
    const n = (this.counters.get(key) ?? 0) + 1;
    if (n > cap) return false;
    this.counters.set(key, n);
    return true;
  }
  async rarityCount(g: string, s: number, r: Rarity) {
    return this.counters.get(`${g}:${s}:${r}`) ?? 0;
  }
  async addSeasonPoints(g: string, s: number, p: string, d: number) {
    const b = this.boards.get(`${g}:${s}`) ?? new Map();
    b.set(p, (b.get(p) ?? 0) + d);
    this.boards.set(`${g}:${s}`, b);
  }
  async leaderboard(g: string, s: number, limit: number) {
    const b = this.boards.get(`${g}:${s}`) ?? new Map<string, number>();
    return [...b.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([playerId, points]) => ({ playerId, points }));
  }
  async getCard(id: string) {
    const c = this.cards.get(id);
    return c ? structuredClone(c) : null;
  }
  async saveCard(c: EcoCard) {
    this.cards.set(c.id, structuredClone(c));
  }
  async retireCard(c: EcoCard) {
    this.cards.delete(c.id);
  }
  async feed(groupId: string, kind: string, text: string) {
    this.feedLog.push({ groupId, kind, text });
  }
}
