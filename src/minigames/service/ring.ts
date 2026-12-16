/**
 * Le Ring côté serveur : affiches, paris, résolution des combats et paiement des tickets.
 *
 * Rien ne tourne en tâche de fond. Un combat est créé à la première visite de son créneau, et
 * résolu à la première visite après l'heure du combat, sous verrou, avec une graine tirée à ce
 * moment-là : personne ne peut connaître le résultat avant la fermeture des paris.
 */
import { emitNotify } from "../bridges.ts";
import type { MinigameEvent } from "../bridges.ts";
import { FEED, JOURNAL, RING, fill } from "../copy.ts";
import { payoutOf, proposeFight, validStake } from "../engine/bets.ts";
import { fail } from "../errors.ts";
import { gameWeekKey } from "../time.ts";
import type { Bet, Fight, FightView } from "../types.ts";
import { randomId, secretSeed } from "../util.ts";
import { C, MK, TTL, closeGame, emptyOutcome, journal, loadPeople, loadPool, nameOf, needPool, once, pay, redactSide, today, withLock } from "./context.ts";
import type { Ctx, People, Pool } from "./context.ts";

/** Les paris ferment un peu avant le combat, pour qu'aucun ticket n'arrive pendant la résolution. */
export const CLOSE_BEFORE_MS = 3000;
export const KEEP_S = Math.ceil(C.bets.keepMs / 1000);

export const saveFight = (ctx: Ctx, f: Fight) => ctx.store.set(MK.fight(f.gid, f.id), f, KEEP_S);

const sourceIds = (f: Fight) => f.sides.flatMap((s) => s.cards.map((c) => c.sourceId).filter(Boolean)) as string[];

export async function fightView(ctx: Ctx, f: Fight, uid: string, pool: Pool, names: Record<string, string>): Promise<FightView> {
  const now = ctx.now();
  const bets = await ctx.store.hgetall<Bet>(MK.bets(f.gid, f.id));
  const resolved = f.status === "resolved";
  const mine = bets[uid];
  const totals: [number, number] = [0, 0];
  for (const b of Object.values(bets)) totals[b.side] += b.stake;
  return {
    id: f.id,
    kind: f.kind,
    title: f.sides.some((s) => redactSide(s, pool) !== s && s.cards.length === 1) ? RING.express : f.title,
    hook: f.hook,
    sides: [redactSide(f.sides[0], pool), redactSide(f.sides[1], pool)],
    odds: f.odds,
    opensAt: f.opensAt,
    closesAt: f.closesAt,
    revealAt: f.revealAt,
    status: resolved ? "resolved" : now < f.closesAt ? "open" : "closed",
    // Le résultat ne sort du serveur qu'une fois le combat résolu.
    seed: resolved ? f.seed : undefined,
    winner: resolved ? f.winner : undefined,
    pool: totals,
    bettors: Object.entries(bets)
      .map(([id, b]) => ({ uid: id, username: names[id] ?? "Ancien joueur", side: b.side, stake: b.stake }))
      .sort((a, b) => b.stake - a.stake),
    myBet: mine ? { side: mine.side, stake: mine.stake, odds: mine.odds, gain: payoutOf(mine.stake, mine.odds), paid: resolved ? mine.paid : undefined } : null,
    tournamentId: f.tournamentId,
  };
}

/** Le combat permanent : un par créneau de deux heures, créé à la première visite. */
export async function ensureSlotFight(ctx: Ctx, gid: string, pool: Pool, people: People): Promise<Fight | null> {
  const slot = Math.floor(ctx.now() / C.bets.slotMs);
  const id = `s${slot}`;
  const existing = await ctx.store.get<Fight>(MK.fight(gid, id));
  if (existing || !pool.enough) return existing;
  return withLock(ctx, gid, `fight:${id}`, async () => {
    const again = await ctx.store.get<Fight>(MK.fight(gid, id));
    if (again) return again;
    const made = proposeFight(pool.cards, people.names, secretSeed(), ctx.engine);
    if (!made) return null;
    const revealAt = (slot + 1) * C.bets.slotMs;
    const fight: Fight = { id, gid, kind: "creneau", title: made.title, hook: made.hook, sides: made.sides, p: made.p, odds: made.odds, opensAt: slot * C.bets.slotMs, closesAt: revealAt - CLOSE_BEFORE_MS, revealAt, status: "open" };
    await saveFight(ctx, fight);
    await ctx.store.zadd(MK.fights(gid), id, fight.opensAt, { ttlS: KEEP_S });
    return fight;
  });
}

/** Combat express : lancé par un joueur, 90 secondes pour parier, résultat dans la foulée. */
export async function expressFight(ctx: Ctx, gid: string, uid: string): Promise<FightView> {
  const pool = await loadPool(ctx, gid);
  needPool(pool);
  const people = await loadPeople(ctx, gid);
  return withLock(ctx, gid, "express", async () => {
    const now = ctx.now();
    const current = await ctx.store.get<{ id: string; freeAt: number }>(MK.express(gid));
    if (current && now < current.freeAt) fail(409, "Un combat express est déjà en cours. Le ring se libère dans un instant.");
    const made = proposeFight(pool.cards, people.names, secretSeed(), ctx.engine);
    if (!made) fail(409, "Pas assez de cartes pour monter une affiche.");
    const revealAt = now + C.bets.expressMs;
    const fight: Fight = { id: randomId("x"), gid, kind: "express", title: made!.title, hook: made!.hook, sides: made!.sides, p: made!.p, odds: made!.odds, opensAt: now, closesAt: revealAt - CLOSE_BEFORE_MS, revealAt, status: "open", createdBy: uid };
    await saveFight(ctx, fight);
    await ctx.store.zadd(MK.fights(gid), fight.id, fight.opensAt, { ttlS: KEEP_S });
    await ctx.store.set(MK.express(gid), { id: fight.id, freeAt: revealAt + C.bets.expressCooldownMs }, KEEP_S);
    const name = people.names[uid] ?? "Quelqu'un";
    await journal(ctx, gid, "ring", fill(JOURNAL.express, { name, title: fight.title }), sourceIds(fight));
    // Une soirée enchaîne les combats express : les téléphones des absents ne sonnent pas à chaque fois.
    if (await once(ctx, gid, "notif:express", C.notify.expressEveryS)) {
      await emitNotify(gid, people.ids.filter((id) => id !== uid), "minigames.live", `${name} lance un combat express : ${fight.title}. ${Math.round(C.bets.expressMs / 1000)} secondes pour parier.`, `/ring/${fight.id}`);
    }
    return fightView(ctx, fight, uid, pool, people.names);
  });
}

export async function placeBet(ctx: Ctx, gid: string, uid: string, fightId: string, side: unknown, rawStake: unknown): Promise<FightView> {
  const stake = validStake(rawStake);
  if (stake === null) fail(400, `La mise va de ${C.bets.minStake} à ${C.bets.maxStake} jetons.`);
  if (side !== 0 && side !== 1) fail(400, "Choisis un coin du ring.");
  const amount = stake!;
  const pick = side as 0 | 1;
  const fight = await ctx.store.get<Fight>(MK.fight(gid, String(fightId)));
  if (!fight) fail(404, "Ce combat n'existe plus.");
  const f = fight!;
  const now = ctx.now();
  if (f.status !== "open" || now < f.opensAt || now >= f.closesAt) fail(409, "Les jeux sont faits : les paris sont fermés pour ce combat.");
  const betsKey = MK.bets(gid, f.id);
  if (await ctx.store.hget<Bet>(betsKey, uid)) fail(409, "Tu as déjà un ticket sur ce combat.");

  // Dans l'ordre : plafond du jour, débit, puis ticket. Chaque étape qui échoue annule les précédentes.
  const capKey = MK.day(gid, today(ctx), "stakes", uid);
  if (!(await ctx.store.incrCapped(capKey, amount, C.bets.dailyStakeCap, TTL.day, true))) fail(429, `Plafond de mises atteint pour aujourd'hui (${C.bets.dailyStakeCap} jetons). Le guichet rouvre à 6 h.`);
  const debit = await ctx.store.addCoins(gid, uid, -amount);
  if (!debit.ok) {
    await ctx.store.incrBy(capKey, -amount);
    fail(402, "Pas assez de jetons pour cette mise.");
  }
  const bet: Bet = { uid, side: pick, stake: amount, odds: f.odds[pick], at: now };
  const refund = async () => {
    await ctx.store.addCoins(gid, uid, amount);
    await ctx.store.incrBy(capKey, -amount);
  };
  if (!(await ctx.store.hsetNX(betsKey, uid, bet, KEEP_S))) {
    await refund();
    fail(409, "Tu as déjà un ticket sur ce combat.");
  }
  // Le combat a pu être résolu pendant qu'on enregistrait : le ticket est alors annulé et remboursé.
  const after = await ctx.store.get<Fight>(MK.fight(gid, f.id));
  if (!after || after.status !== "open") {
    await ctx.store.hdel(betsKey, uid);
    await refund();
    fail(409, "Trop tard, le combat a commencé. Ta mise t'est rendue.");
  }
  await ctx.store.zincrBy(MK.board(gid, `paris:${gameWeekKey(now)}`), uid, -amount, TTL.week);
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  if (amount >= 50) await journal(ctx, gid, "ring", fill(JOURNAL.betPlaced, { name: people.names[uid] ?? "Quelqu'un", n: amount, side: f.sides[pick].label }), sourceIds(f));
  return fightView(ctx, f, uid, pool, people.names);
}

/** Résout un combat dont l'heure est passée, puis paie les tickets gagnants. Sans effet si c'est déjà fait. */
export async function settleFight(ctx: Ctx, gid: string, f: Fight): Promise<Fight> {
  if (f.status === "resolved" && f.settled) return f;
  if (f.status === "open" && ctx.now() < f.revealAt) return f;
  return withLock(ctx, gid, `fight:${f.id}`, async () => {
    const cur = (await ctx.store.get<Fight>(MK.fight(gid, f.id))) ?? f;
    if (cur.status === "open") {
      // Les combats de tournoi arrivent avec leur graine ; les autres la reçoivent maintenant.
      cur.seed = cur.seed ?? secretSeed();
      cur.winner = cur.winner ?? ctx.engine(cur.sides[0].cards, cur.sides[1].cards, cur.seed).winner;
      cur.status = "resolved";
      cur.resolvedAt = ctx.now();
      await saveFight(ctx, cur);
    }
    if (!cur.settled) {
      await payBets(ctx, gid, cur);
      cur.settled = true;
      await saveFight(ctx, cur);
    }
    return cur;
  });
}

async function payBets(ctx: Ctx, gid: string, f: Fight): Promise<void> {
  const betsKey = MK.bets(gid, f.id);
  const entries = Object.entries(await ctx.store.hgetall<Bet>(betsKey));
  if (!entries.length) return;
  const names = await ctx.store.usernames(entries.map(([uid]) => uid));
  const week = gameWeekKey(f.revealAt);
  for (const [uid, bet] of entries) {
    if (bet.paid !== undefined) continue;
    const won = bet.side === f.winner;
    const gain = won ? payoutOf(bet.stake, bet.odds) : 0;
    const name = names[uid] ?? "Quelqu'un";
    const label = f.sides[bet.side].label;
    if (won && (await once(ctx, gid, `bet:${f.id}:${uid}`))) {
      await pay(ctx, gid, uid, gain);
      await ctx.store.zincrBy(MK.board(gid, `paris:${week}`), uid, gain, TTL.week);
      if (bet.odds >= 2.5 || gain - bet.stake >= 20) await journal(ctx, gid, "ring", fill(JOURNAL.betWon, { name, n: gain, side: label, odds: bet.odds.toFixed(2) }), sourceIds(f));
      if (bet.odds >= C.bets.feedOdds && bet.stake >= 10) await ctx.store.pushFeed(gid, "minijeu", fill(FEED.betJackpot, { name, n: gain, odds: bet.odds.toFixed(2) }));
    } else if (!won && bet.stake >= 50) {
      await journal(ctx, gid, "ring", fill(JOURNAL.betLost, { name, n: bet.stake }));
    }
    bet.paid = gain;
    await ctx.store.hset(betsKey, uid, bet);
    // Un ticket réglé est une partie jouée, gagnée ou non.
    const events: MinigameEvent[] = [{ kind: "minigame.played", id: `mg:pari:${f.id}:${uid}` }];
    if (won) events.push({ kind: "bet.won", id: `mg:bet:${f.id}:${uid}` });
    await closeGame(ctx, gid, uid, emptyOutcome(), events);
  }
}

/** Un combat, résolu s'il est temps. */
export async function getFight(ctx: Ctx, gid: string, uid: string, fightId: string): Promise<FightView> {
  const fight = await ctx.store.get<Fight>(MK.fight(gid, String(fightId)));
  if (!fight) fail(404, "Ce combat n'existe plus.");
  const [pool, people] = await Promise.all([loadPool(ctx, gid), loadPeople(ctx, gid)]);
  return fightView(ctx, await settleFight(ctx, gid, fight!), uid, pool, people.names);
}

/**
 * Les combats à montrer dans le Ring : celui du créneau, l'express en cours, les résultats récents
 * et les tickets du joueur des dernières 48 heures.
 */
export async function ringFights(ctx: Ctx, gid: string, uid: string, pool: Pool, people: People): Promise<FightView[]> {
  const now = ctx.now();
  await ensureSlotFight(ctx, gid, pool, people);
  const ids = (await ctx.store.ztop(MK.fights(gid), 14)).map((e) => e.member);
  const stored = await ctx.store.getMany<Fight>(ids.map((id) => MK.fight(gid, id)));
  const views: FightView[] = [];
  for (let i = 0; i < ids.length; i++) {
    if (!stored[i]) {
      await ctx.store.zrem(MK.fights(gid), ids[i]);
      continue;
    }
    const f = await settleFight(ctx, gid, stored[i]!);
    const view = await fightView(ctx, f, uid, pool, people.names);
    const age = now - f.revealAt;
    const recent = f.kind === "express" ? age < 20 * 60_000 : age < C.bets.slotMs;
    if (view.status !== "resolved" || recent || view.myBet) views.push(view);
  }
  const rank = (v: FightView) => (v.status === "resolved" ? 2 : v.kind === "express" ? 0 : 1);
  return views.sort((a, b) => rank(a) - rank(b) || b.revealAt - a.revealAt).slice(0, 8);
}

/** Un combat express ou un ticket en attente : de quoi allumer le badge du bouton d'accès. */
export async function expressOpen(ctx: Ctx, gid: string): Promise<boolean> {
  const current = await ctx.store.get<{ id: string; freeAt: number }>(MK.express(gid));
  return !!current && ctx.now() < current.freeAt - C.bets.expressCooldownMs;
}

export { nameOf };
