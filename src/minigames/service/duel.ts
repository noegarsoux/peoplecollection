/**
 * Duels à deux sur un seul téléphone (Le Pli, Flash).
 *
 * La partie se joue entièrement dans le navigateur : le serveur ne fait qu'enregistrer le score,
 * tenir le compteur des face-à-face et verser une petite prime de participation. Comme il ne peut
 * pas vérifier le résultat, la prime est la même pour les deux joueurs, et limitée à trois par jour.
 */
import { DUEL, GAMES, JOURNAL, fill } from "../copy.ts";
import { fail } from "../errors.ts";
import type { DuelGame } from "../types.ts";
import { cleanText } from "../util.ts";
import { C, MK, TTL, closeGame, emptyOutcome, journal, loadPeople, once, pay, today, withLock } from "./context.ts";
import type { Ctx } from "./context.ts";

export type DuelInput = { game?: unknown; players?: unknown; score?: unknown };
export type DuelRecord = { a: string; b: string; aWins: number; bWins: number; draws: number };
export type DuelResult = { coins: Record<string, number>; record: DuelRecord | null };

export async function duelFinish(ctx: Ctx, gid: string, uid: string, input: DuelInput): Promise<DuelResult> {
  const game = String(input.game) as DuelGame;
  if (game !== "pli" && game !== "flash") fail(400, "Duel inconnu.");
  const raw = Array.isArray(input.players) ? input.players : [];
  const score = (Array.isArray(input.score) ? input.score : []).map((n) => Math.floor(Number(n)));
  if (raw.length !== 2 || score.length !== 2 || score.some((n) => !Number.isFinite(n) || n < 0)) fail(400, "Résultat de duel incomplet.");
  const people = await loadPeople(ctx, gid);
  const players = raw.map((p: any) => {
    const id = typeof p?.uid === "string" && people.names[p.uid] ? p.uid : null;
    return { uid: id as string | null, name: id ? people.names[id] : cleanText(p?.name, 20) || DUEL.guest };
  });
  if (!players.some((p) => p.uid === uid)) fail(403, "Tu dois faire partie du duel pour l'enregistrer.");
  if (players[0].uid && players[0].uid === players[1].uid) fail(400, "Il faut deux personnes différentes pour un duel.");

  // Un score plausible : cinq plis à se partager, ou le premier à cinq points.
  const [x, y] = score;
  if (game === "pli" && (x + y < 1 || x + y > C.duel.pli.hand)) fail(400, "Score impossible pour Le Pli.");
  if (game === "flash" && (Math.max(x, y) !== C.duel.reflex.target || Math.min(x, y) >= C.duel.reflex.target)) fail(400, "Score impossible pour Flash.");
  // Une vraie partie dure plus de vingt secondes.
  if (!(await once(ctx, gid, `duel:${uid}`, 20))) fail(429, "Doucement : un duel à la fois.");

  const coins: Record<string, number> = {};
  for (const p of players) {
    if (!p.uid) continue;
    const rewarded = await ctx.store.incrCapped(MK.day(gid, today(ctx), "duels", p.uid), 1, C.duel.rewardedPerDay, TTL.day);
    coins[p.uid] = rewarded ? await pay(ctx, gid, p.uid, C.duel.coins) : 0;
    await closeGame(ctx, gid, p.uid, emptyOutcome(), [{ kind: "minigame.played", id: `mg:duel:${gid}:${p.uid}:${ctx.now()}` }]);
  }

  const name = GAMES[game].name;
  if (x === y) await journal(ctx, gid, "duel", fill(JOURNAL.duelDraw, { a: players[0].name, b: players[1].name, game: name }));
  else {
    const [w, l] = x > y ? [0, 1] : [1, 0];
    await journal(ctx, gid, "duel", fill(JOURNAL.duel, { a: players[w].name, b: players[l].name, x: score[w], y: score[l], game: name }));
  }

  // Compteur des face-à-face, entre deux joueurs du groupe seulement.
  let record: DuelRecord | null = null;
  if (players[0].uid && players[1].uid) {
    const [first, second] = players[0].uid < players[1].uid ? [0, 1] : [1, 0];
    const field = `${players[first].uid}|${players[second].uid}`;
    record = await withLock(ctx, gid, "duels", async () => {
      const cur = (await ctx.store.hget<DuelRecord>(MK.duels(gid), field)) ?? { a: players[first].uid!, b: players[second].uid!, aWins: 0, bWins: 0, draws: 0 };
      if (x === y) cur.draws++;
      else if (score[first] > score[second]) cur.aWins++;
      else cur.bWins++;
      await ctx.store.hset(MK.duels(gid), field, cur);
      return cur;
    });
  }
  return { coins, record };
}
