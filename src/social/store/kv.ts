/**
 * Sous-ensemble de Redis utilisé par le module social.
 * Deux implémentations : Upstash (prod) et mémoire (tests, dev sans Redis).
 */
export interface KV {
  get<T>(key: string): Promise<T | null>;
  mget<T>(keys: string[]): Promise<(T | null)[]>;
  /** Retourne false si `nx` et que la clé existe déjà. */
  set(key: string, value: unknown, opts?: { nx?: boolean; px?: number }): Promise<boolean>;
  del(...keys: string[]): Promise<void>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<void>;

  sadd(key: string, ...members: string[]): Promise<void>;
  srem(key: string, ...members: string[]): Promise<void>;
  smembers(key: string): Promise<string[]>;
  sismember(key: string, member: string): Promise<boolean>;
  scard(key: string): Promise<number>;

  zadd(key: string, score: number, member: string): Promise<void>;
  zincrby(key: string, increment: number, member: string): Promise<number>;
  zrem(key: string, ...members: string[]): Promise<void>;
  zscore(key: string, member: string): Promise<number | null>;
  /** Membres du plus grand au plus petit score. */
  zrevrange(key: string, start: number, stop: number): Promise<{ member: string; score: number }[]>;

  /** Membres dont le score est dans [min, max], du plus petit au plus grand. */
  zrangebyscore(key: string, min: number, max: number): Promise<string[]>;
  /** Tous les membres, du plus grand au plus petit score. */
  zmembersRev(key: string): Promise<string[]>;

  hget<T>(key: string, field: string): Promise<T | null>;
  hset(key: string, field: string, value: unknown): Promise<void>;
  hgetall<T>(key: string): Promise<Record<string, T>>;
  hdel(key: string, ...fields: string[]): Promise<void>;

  lpush(key: string, ...values: unknown[]): Promise<void>;
  lrange<T = string>(key: string, start: number, stop: number): Promise<T[]>;
  
  ltrim(key: string, start: number, stop: number): Promise<void>;
}
