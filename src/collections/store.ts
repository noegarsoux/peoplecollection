import type { CardLike } from "./engine";

/** Ce dont le service a besoin. Redis en prod (redis-store.ts), mémoire dans les tests. */
export interface CollectionsStore {
  loadCards(gid: string): Promise<CardLike[]>;
  memberIds(gid: string): Promise<string[]>;
  /** true la première fois seulement (SET NX) : garantit qu'une récompense n'est versée qu'une fois. */
  claim(key: string): Promise<boolean>;
  credit(gid: string, uid: string, coins: number): Promise<void>;
  feed(gid: string, text: string, cardId?: string): Promise<void>;
  usernames(ids: string[]): Promise<Record<string, string>>;
}

export class MemoryCollectionsStore implements CollectionsStore {
  cards = new Map<string, CardLike[]>();
  members = new Map<string, string[]>();
  claimed = new Set<string>();
  coins = new Map<string, number>();
  feedLog: string[] = [];
  names: Record<string, string> = {};

  async loadCards(gid: string) {
    return this.cards.get(gid) ?? [];
  }
  async memberIds(gid: string) {
    return this.members.get(gid) ?? [];
  }
  async claim(key: string) {
    if (this.claimed.has(key)) return false;
    this.claimed.add(key);
    return true;
  }
  async credit(gid: string, uid: string, coins: number) {
    this.coins.set(`${gid}:${uid}`, (this.coins.get(`${gid}:${uid}`) ?? 0) + coins);
  }
  async feed(_gid: string, text: string) {
    this.feedLog.push(text);
  }
  async usernames(ids: string[]) {
    return Object.fromEntries(ids.map((id) => [id, this.names[id] ?? id]));
  }
}
