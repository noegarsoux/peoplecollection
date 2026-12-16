/**
 * Socle commun des services : clés Redis du module, cartes admises, verrous, récompenses, journal.
 */
import { emitEconomy } from "../bridges.ts";
import type { MinigameEvent } from "../bridges.ts";
import { MINIGAMES as C } from "../config.ts";
import { JOURNAL, fill } from "../copy.ts";
import type { FightEngine } from "../engine/fight.ts";
import { countPeople, eligibleCards } from "../engine/pool.ts";
import { GameError, fail } from "../errors.ts";
import type { Store } from "../store.ts";
import { DAY, HOUR, gameDayKey } from "../time.ts";
import type { BoardEntry, Card, FighterCard, GameOutcome, JournalEntry, Side } from "../types.ts";
import { randomId } from "../util.ts";

export type Ctx = {
  store: Store;
  now: () => number;
  engine: FightEngine;
  /** Durée pendant laquelle les lectures répétées des écrans en direct sont gardées en mémoire (0 = jamais). */
  cacheMs?: number;
};

const memo = new Map<string, { at: number; value: unknown }>();

/**
 * Garde un résultat quelques secondes en mémoire. Réservé aux écrans qui se rafraîchissent tout
 * seuls (Ring, tournoi) : huit téléphones qui interrogent le serveur en même temps ne relisent
 * pas huit fois les cartes du groupe.
 */
export async function cached<T>(ctx: Ctx, key: string, fn: () => Promise<T>): Promise<T> {
  if (!ctx.cacheMs) return fn();
  const hit = memo.get(key);
  if (hit && ctx.now() - hit.at < ctx.cacheMs) return hit.value as T;
  const value = await fn();
  if (memo.size > 200) memo.clear();
  memo.set(key, { at: ctx.now(), value });
  return value;
}

/** Toutes les clés du module commencent par `mg:{gid}:` (voir README.md). */
export const MK = {
  run: (gid: string, id: string) => `mg:${gid}:run:${id}`,
  hlCurrent: (gid: string, uid: string) => `mg:${gid}:hl:current:${uid}`,
  hlDaily: (gid: string, day: string) => `mg:${gid}:hl:daily:${day}`,
  hlDailySteps: (gid: string, day: string) => `mg:${gid}:hl:steps:${day}`,
  board: (gid: string, game: string) => `mg:${gid}:board:${game}`,
  day: (gid: string, day: string, counter: string, uid: string) => `mg:${gid}:day:${day}:${counter}:${uid}`,
  once: (gid: string, what: string) => `mg:${gid}:once:${what}`,
  lock: (gid: string, what: string) => `mg:${gid}:lock:${what}`,
  loyalty: (gid: string) => `mg:${gid}:loyalty`,
  loyaltyDone: (gid: string) => `mg:${gid}:loyalty:done`,
  fight: (gid: string, id: string) => `mg:${gid}:fight:${id}`,
  bets: (gid: string, id: string) => `mg:${gid}:bets:${id}`,
  fights: (gid: string) => `mg:${gid}:fights`,
  express: (gid: string) => `mg:${gid}:express`,
  arena: (gid: string, uid: string) => `mg:${gid}:arena:${uid}`,
  ghosts: (gid: string) => `mg:${gid}:ghosts`,
  tournament: (gid: string, id: string) => `mg:${gid}:tournament:${id}`,
  tournaments: (gid: string) => `mg:${gid}:tournaments`,
  journal: (gid: string) => `mg:${gid}:journal`,
  optOut: (gid: string) => `mg:${gid}:optout`,
  duels: (gid: string) => `mg:${gid}:duels`,
  open: (gid: string) => `mg:${gid}:open`,
};

export const TTL = {
  run: 2 * 3600,
  day: 2 * 86400,
  week: 21 * 86400,
  once: 7 * 86400,
  lock: 10,
};

// ---------------------------------------------------------------------------
// Cartes admises et joueurs

export type Pool = {
  cards: Card[];
  byId: Map<string, Card>;
  people: number;
  /** Assez de cartes pour ouvrir la salle. */
  enough: boolean;
  /** Assez de personnes différentes pour les quiz. */
  quiz: boolean;
  arena: boolean;
};

/** Cartes du groupe qui ont le droit d'apparaître dans un mini-jeu, à cet instant. */
export async function loadPool(ctx: Ctx, gid: string): Promise<Pool> {
  const [all, hiddenIds, optOut] = await Promise.all([ctx.store.cards(gid), ctx.store.hiddenCardIds(gid), ctx.store.hgetall<unknown>(MK.optOut(gid))]);
  const cards = eligibleCards(all, { hiddenIds, optedOut: new Set(Object.keys(optOut)) });
  const people = countPeople(cards);
  return {
    cards,
    byId: new Map(cards.map((c) => [c.id, c])),
    people,
    enough: cards.length >= C.pool.minCards,
    quiz: cards.length >= C.pool.minCards && people >= C.pool.minPeople,
    arena: cards.length >= C.arena.minCards,
  };
}

export function needPool(pool: Pool, what: "enough" | "quiz" | "arena" = "enough") {
  if (pool[what]) return;
  if (what === "arena") fail(409, `Il faut au moins ${C.arena.minCards} cartes dans le groupe pour ouvrir l'Arène.`);
  if (what === "quiz") fail(409, `Il faut au moins ${C.pool.minCards} cartes de ${C.pool.minPeople} personnes différentes pour lancer un quiz.`);
  fail(409, `Il faut au moins ${C.pool.minCards} cartes dans le groupe pour jouer.`);
}

export type People = { ids: string[]; names: Record<string, string>; list: { id: string; username: string }[] };

export async function loadPeople(ctx: Ctx, gid: string): Promise<People> {
  const members = await ctx.store.members(gid);
  const ids = members.map((m) => m.userId);
  const names = await ctx.store.usernames(ids);
  return { ids, names, list: ids.map((id) => ({ id, username: names[id] ?? "Ancien joueur" })) };
}

export async function nameOf(ctx: Ctx, uid: string): Promise<string> {
  return (await ctx.store.usernames([uid]))[uid] ?? "Quelqu'un";
}

const GONE = "Carte retirée";

/**
 * Une carte supprimée, signalée ou retirée des mini-jeux par la personne concernée ne doit plus
 * apparaître nulle part, y compris dans un combat déjà enregistré : on masque son nom à l'affichage.
 */
export function redactCard(card: FighterCard, pool: Pool): FighterCard {
  if (card.bot || !card.sourceId || pool.byId.has(card.sourceId)) return card;
  return { ...card, nickname: GONE, title: "" };
}

export function redactSide(side: Side, pool: Pool): Side {
  const cards = side.cards.map((c) => redactCard(c, pool));
  const hidden = cards.some((c, i) => c !== side.cards[i]);
  // Le nom d'une équipe peut reprendre celui d'une carte (duel à un contre un).
  return { ...side, cards, label: hidden && side.cards.length === 1 ? GONE : side.label };
}

export const isLive = (card: FighterCard, pool: Pool) => !!card.bot || !card.sourceId || pool.byId.has(card.sourceId);

// ---------------------------------------------------------------------------
// Verrous

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Exécute `fn` seul sur cette ressource. Si elle reste prise, le joueur est invité à réessayer. */
export async function withLock<T>(ctx: Ctx, gid: string, what: string, fn: () => Promise<T>): Promise<T> {
  const key = MK.lock(gid, what);
  let held = false;
  for (let attempt = 0; attempt < 12 && !held; attempt++) {
    held = await ctx.store.setNX(key, 1, TTL.lock);
    if (!held) await sleep(40 + attempt * 20);
  }
  if (!held) throw new GameError(409, "Une action est déjà en cours, réessaie dans un instant.");
  try {
    return await fn();
  } finally {
    await ctx.store.del(key);
  }
}

/** Vrai la première fois seulement : garantit qu'un versement n'est fait qu'une fois. */
export const once = (ctx: Ctx, gid: string, what: string, ttlS: number = TTL.once) => ctx.store.setNX(MK.once(gid, what), 1, ttlS);

// ---------------------------------------------------------------------------
// Journée de jeu et compteurs

export const today = (ctx: Ctx) => gameDayKey(ctx.now());

export async function dayCount(ctx: Ctx, gid: string, counter: string, uid: string): Promise<number> {
  return Number((await ctx.store.get<number>(MK.day(gid, today(ctx), counter, uid))) ?? 0);
}

// ---------------------------------------------------------------------------
// Jetons

/** Verse des jetons sans plafond (gains de paris, tournois, Arène, primes). */
export async function pay(ctx: Ctx, gid: string, uid: string, amount: number): Promise<number> {
  if (amount <= 0) return 0;
  const res = await ctx.store.addCoins(gid, uid, Math.floor(amount));
  return res.ok ? Math.floor(amount) : 0;
}

/** Verse des jetons dans la limite du plafond quotidien des jeux solo. */
export async function payCapped(ctx: Ctx, gid: string, uid: string, amount: number): Promise<{ paid: number; capped: boolean }> {
  const want = Math.max(0, Math.floor(amount));
  if (!want) return { paid: 0, capped: false };
  const granted = await ctx.store.incrCapped(MK.day(gid, today(ctx), "arcade", uid), want, C.arcadeDailyCap, TTL.day);
  const paid = await pay(ctx, gid, uid, granted);
  return { paid, capped: paid < want };
}

/** Prélève des jetons. Renvoie false si le joueur n'en a pas assez (rien n'est prélevé). */
export async function charge(ctx: Ctx, gid: string, uid: string, amount: number): Promise<boolean> {
  if (amount <= 0) return true;
  return (await ctx.store.addCoins(gid, uid, -Math.floor(amount))).ok;
}

/**
 * Une case sur la carte de fidélité pour une partie terminée (quatre cases par jour au plus).
 * La dixième case paie et remet la carte à zéro.
 */
export async function stamp(ctx: Ctx, gid: string, uid: string): Promise<{ stamp: boolean; loyaltyCoins: number }> {
  const got = await ctx.store.incrCapped(MK.day(gid, today(ctx), "stamps", uid), 1, C.loyalty.stampsPerDay, TTL.day);
  if (!got) return { stamp: false, loyaltyCoins: 0 };
  const total = await ctx.store.hincrBy(MK.loyalty(gid), uid, 1);
  if (total < C.loyalty.stamps) return { stamp: true, loyaltyCoins: 0 };
  await ctx.store.hincrBy(MK.loyalty(gid), uid, -C.loyalty.stamps);
  await ctx.store.hincrBy(MK.loyaltyDone(gid), uid, 1);
  const coins = await pay(ctx, gid, uid, C.loyalty.coins);
  await journal(ctx, gid, "fidelite", fill(JOURNAL.loyalty, { name: await nameOf(ctx, uid), n: coins }));
  return { stamp: true, loyaltyCoins: coins };
}

export const emptyOutcome = (): GameOutcome => ({ earned: 0, paid: 0, capped: false, bonus: [], record: null, stamp: false, loyaltyCoins: 0 });

/**
 * Fin de partie commune : case de fidélité, puis ce que la partie vaut pour le module économie.
 * Une partie compte pour la progression quand elle remplit une case (quatre par jour), un exploit
 * tant que son plafond du jour n'est pas atteint (`economyCaps`).
 */
export async function closeGame(ctx: Ctx, gid: string, uid: string, outcome: GameOutcome, events: MinigameEvent[]): Promise<GameOutcome> {
  const s = await stamp(ctx, gid, uid);
  outcome.stamp = s.stamp;
  outcome.loyaltyCoins = s.loyaltyCoins;
  for (const ev of events) {
    const counts = ev.kind === "minigame.played" ? s.stamp : (await ctx.store.incrCapped(MK.day(gid, today(ctx), `eco:${ev.kind}`, uid), 1, C.economyCaps[ev.kind], TTL.day)) > 0;
    if (counts) await emitEconomy(gid, uid, ev);
  }
  return outcome;
}

// ---------------------------------------------------------------------------
// Journal de la salle et classements

export async function journal(ctx: Ctx, gid: string, kind: string, text: string, cards?: string[]): Promise<void> {
  const entry: JournalEntry = { id: randomId("j"), at: ctx.now(), kind, text, ...(cards?.length ? { cards } : {}) };
  await ctx.store.lpushTrim(MK.journal(gid), entry, C.journalSize);
}

export async function readJournal(ctx: Ctx, gid: string, pool: Pool, count = 20): Promise<JournalEntry[]> {
  const list = await ctx.store.lrange<JournalEntry>(MK.journal(gid), 0, C.journalSize - 1);
  return list.filter((e) => !e.cards?.some((id) => !pool.byId.has(id))).slice(0, count);
}

export async function board(ctx: Ctx, key: string, names: Record<string, string>, count = 10): Promise<BoardEntry[]> {
  const top = await ctx.store.ztop(key, count);
  return top.filter((e) => names[e.member]).map((e) => ({ uid: e.member, username: names[e.member], score: Math.floor(e.score) }));
}

export { C, DAY, HOUR };
