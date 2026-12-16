import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { setMinigamesEconomyHook, setMinigamesNotifyHook } from "../bridges.ts";
import type { MinigameEvent } from "../bridges.ts";
import { MINIGAMES as C } from "../config.ts";
import { hlPot, hlSecured } from "../engine/hl.ts";
import { fight } from "../engine/fight.ts";
import { toFighter } from "../engine/pool.ts";
import { GameError } from "../errors.ts";
import { MK } from "../service/context.ts";
import { createService } from "../service/index.ts";
import { MemoryStore } from "../store.ts";
import { DAY, HOUR, MINUTE } from "../time.ts";
import type { ArenaView, Fight, HlRun, HlView, QuizRun, QuizView, Tournament, TournamentView } from "../types.ts";
import { GID, MEMBERS, fakeClock, makeCard, sampleCards } from "./fixtures.ts";

function setup(opts: { coins?: number; cards?: number } = {}) {
  const clock = fakeClock();
  const store = new MemoryStore(clock.now);
  store.seed(GID, MEMBERS.map((m) => ({ ...m, coins: opts.coins ?? 500 })), sampleCards(opts.cards ?? 16));
  const game = createService({ store, now: clock.now });
  const coins = async (uid: string) => (await store.member(GID, uid))!.coins;
  return { clock, store, game, coins };
}

async function rejects(promise: Promise<unknown>, status: number) {
  await assert.rejects(promise, (e: unknown) => e instanceof GameError && e.status === status, `attendu : erreur ${status}`);
}

/** Joue un coup de Quitte ou double en lisant la réponse dans le magasin (le navigateur, lui, ne la voit pas). */
async function hlPlay(t: ReturnType<typeof setup>, uid: string, view: HlView, right: boolean): Promise<HlView> {
  const run = (await t.store.get<HlRun>(MK.run(GID, view.runId)))!;
  const step = run.steps[run.streak];
  const good = step.rightValue >= step.leftValue ? "plus" : "moins";
  const bad = good === "plus" ? "moins" : "plus";
  // Une égalité compte toujours juste : pour rater, on laisse filer le chrono.
  if (!right && step.rightValue === step.leftValue) t.clock.advance(C.hl.stepMs + C.hl.graceMs + 5000);
  t.clock.advance(2000);
  return t.game.hlGuess(GID, uid, view.runId, right ? good : bad);
}

describe("serveur : Quitte ou double", () => {
  it("ne montre jamais la valeur cachée avant le choix", async () => {
    const t = setup();
    const view = await t.game.hlStart(GID, "u1", false);
    assert.equal(view.status, "playing");
    assert.ok(view.step && view.step.leftValue > 0);
    assert.ok(!("rightValue" in view.step!));
    assert.ok(!JSON.stringify(view).includes("rightValue"));
    assert.equal(view.reveal, null);
    const next = await hlPlay(t, "u1", view, true);
    assert.equal(next.reveal!.correct, true);
    assert.ok(next.reveal!.rightValue >= 0);
    assert.equal(next.streak, 1);
  });

  it("paie la cagnotte à l'encaissement", async () => {
    const t = setup();
    let view = await t.game.hlStart(GID, "u1", false);
    for (let i = 0; i < 6; i++) view = await hlPlay(t, "u1", view, true);
    assert.equal(view.pot, hlPot(6));
    assert.equal(view.secured, hlSecured(6));
    view = await t.game.hlCash(GID, "u1", view.runId);
    assert.equal(view.status, "cashed");
    assert.equal(view.outcome!.earned, hlPot(6));
    assert.equal(view.outcome!.paid, hlPot(6));
    assert.equal(await t.coins("u1"), 500 + hlPot(6));
    // Encaisser deux fois ne paie qu'une fois.
    await t.game.hlCash(GID, "u1", view.runId);
    assert.equal(await t.coins("u1"), 500 + hlPot(6));
  });

  it("ne laisse que la part à l'abri après une erreur", async () => {
    const t = setup();
    let view = await t.game.hlStart(GID, "u2", false);
    for (let i = 0; i < 7; i++) view = await hlPlay(t, "u2", view, true);
    view = await hlPlay(t, "u2", view, false);
    assert.equal(view.status, "lost");
    assert.equal(view.outcome!.paid, hlSecured(7));
    assert.equal(await t.coins("u2"), 500 + hlSecured(7));
    assert.ok(view.outcome!.line);
  });

  it("compte un temps dépassé comme une erreur", async () => {
    const t = setup();
    let view = await t.game.hlStart(GID, "u1", false);
    t.clock.advance(C.hl.stepMs + C.hl.graceMs + 2000);
    const run = (await t.store.get<HlRun>(MK.run(GID, view.runId)))!;
    const step = run.steps[0];
    view = await t.game.hlGuess(GID, "u1", view.runId, step.rightValue >= step.leftValue ? "plus" : "moins");
    assert.equal(view.status, "lost");
    assert.equal(view.reveal!.guess, "temps");
  });

  it("plafonne les gains du jour, puis repart le lendemain", async () => {
    const t = setup();
    let earned = 0;
    for (let game = 0; game < 4; game++) {
      let view = await t.game.hlStart(GID, "u1", false);
      for (let i = 0; i < 10; i++) view = await hlPlay(t, "u1", view, true);
      view = await t.game.hlCash(GID, "u1", view.runId);
      earned += view.outcome!.paid;
      if (game === 3) assert.equal(view.outcome!.capped, true);
    }
    assert.equal(earned, C.arcadeDailyCap);
    assert.equal(await t.coins("u1"), 500 + C.arcadeDailyCap);
    t.clock.advance(DAY);
    let view = await t.game.hlStart(GID, "u1", false);
    for (let i = 0; i < 5; i++) view = await hlPlay(t, "u1", view, true);
    view = await t.game.hlCash(GID, "u1", view.runId);
    assert.equal(view.outcome!.paid, hlPot(5));
  });

  it("propose la même série du jour à tout le groupe, une fois par joueur", async () => {
    const t = setup();
    const a = await t.game.hlStart(GID, "u1", true);
    const b = await t.game.hlStart(GID, "u2", true);
    const [ra, rb] = await Promise.all([t.store.get<HlRun>(MK.run(GID, a.runId)), t.store.get<HlRun>(MK.run(GID, b.runId))]);
    assert.deepEqual(ra!.steps, rb!.steps);
    await rejects(t.game.hlStart(GID, "u1", true), 409);
    let view = a;
    for (let i = 0; i < 4; i++) view = await hlPlay(t, "u1", view, true);
    view = await t.game.hlCash(GID, "u1", view.runId);
    assert.deepEqual(view.outcome!.bonus, [{ label: "Défi du jour", coins: C.hl.dailyPlayBonus }]);
    assert.equal(await t.coins("u1"), 500 + hlPot(4) + C.hl.dailyPlayBonus);
    const state = await t.game.state(GID, "u1");
    assert.equal(state.daily.played, true);
    assert.equal(state.daily.myScore, 4);
    assert.deepEqual(state.daily.board.map((e) => [e.uid, e.score]), [["u1", 4]]);
  });

  it("récompense le vainqueur du défi le lendemain, une seule fois", async () => {
    const t = setup();
    let a = await t.game.hlStart(GID, "u1", true);
    for (let i = 0; i < 4; i++) a = await hlPlay(t, "u1", a, true);
    await t.game.hlCash(GID, "u1", a.runId);
    let b = await t.game.hlStart(GID, "u2", true);
    for (let i = 0; i < 4; i++) b = await hlPlay(t, "u2", b, true);
    await t.game.hlCash(GID, "u2", b.runId);
    const before = await t.coins("u1");
    t.clock.advance(DAY);
    const state = await t.game.state(GID, "u3");
    await t.game.state(GID, "u2");
    // À score égal, le premier arrivé l'emporte.
    assert.equal(await t.coins("u1"), before + C.hl.dailyWinnerBonus);
    assert.equal(state.daily.yesterday!.uid, "u1");
    assert.ok(t.store.base.feed.some((f) => f.text.includes("défi du jour")));
  });

  it("signale les records", async () => {
    const t = setup();
    let a = await t.game.hlStart(GID, "u1", false);
    for (let i = 0; i < 6; i++) a = await hlPlay(t, "u1", a, true);
    a = await t.game.hlCash(GID, "u1", a.runId);
    assert.equal(a.outcome!.record, "groupe");
    let b = await t.game.hlStart(GID, "u2", false);
    assert.deepEqual(b.target, { username: "Noé", score: 6 });
    for (let i = 0; i < 3; i++) b = await hlPlay(t, "u2", b, true);
    b = await t.game.hlCash(GID, "u2", b.runId);
    assert.equal(b.outcome!.record, null);
    let c = await t.game.hlStart(GID, "u2", false);
    for (let i = 0; i < 4; i++) c = await hlPlay(t, "u2", c, true);
    c = await t.game.hlCash(GID, "u2", c.runId);
    assert.equal(c.outcome!.record, "perso");
    const state = await t.game.state(GID, "u2");
    assert.deepEqual(state.records.hl, { uid: "u1", username: "Noé", score: 6 });
    assert.equal(state.records.myHl, 4);
  });

  it("solde une partie laissée en plan", async () => {
    const t = setup();
    let view = await t.game.hlStart(GID, "u1", false);
    for (let i = 0; i < 5; i++) view = await hlPlay(t, "u1", view, true);
    t.clock.advance(5 * MINUTE);
    await t.game.state(GID, "u1");
    assert.equal(await t.coins("u1"), 500 + hlSecured(5));
    const run = (await t.store.get<HlRun>(MK.run(GID, view.runId)))!;
    assert.equal(run.status, "lost");
  });

  it("refuse la partie d'un autre joueur", async () => {
    const t = setup();
    const view = await t.game.hlStart(GID, "u1", false);
    await rejects(t.game.hlGuess(GID, "u2", view.runId, "plus"), 404);
    await rejects(t.game.hlCash(GID, "u1", view.runId), 400);
  });
});

/** Répond à une question de quiz en lisant la réponse dans le magasin. */
async function quizPlay(t: ReturnType<typeof setup>, uid: string, view: QuizView, right: boolean, afterMs = 1500): Promise<QuizView> {
  const run = (await t.store.get<QuizRun>(MK.run(GID, view.runId)))!;
  const q = run.questions[run.index];
  t.clock.advance(afterMs);
  const wrong = q.options.find((o) => o.id !== q.answer)!.id;
  return t.game.quizAnswer(GID, uid, view.runId, right ? q.answer : wrong);
}

describe("serveur : quiz", () => {
  it("garde les réponses côté serveur et paie le sans-faute", async () => {
    const t = setup();
    let view = await t.game.quizStart(GID, "u1", "potes");
    assert.equal(view.total, C.quiz.potes.questions);
    assert.ok(!JSON.stringify(view).includes('"answer"'));
    assert.ok(view.question!.options.every((o) => !("cardId" in o)));
    for (let i = 0; i < view.total; i++) {
      t.clock.advance(1800);
      view = await quizPlay(t, "u1", view, true, 500);
      assert.equal(view.reveal!.correct, true);
      assert.equal(view.reveal!.points, 100);
    }
    assert.equal(view.status, "done");
    assert.equal(view.score, 800);
    assert.equal(view.outcome!.earned, 25);
    assert.deepEqual(view.outcome!.bonus, [{ label: "Sans-faute", coins: 5, included: true }]);
    assert.equal(await t.coins("u1"), 525);
    assert.equal(view.outcome!.record, "groupe");
  });

  it("donne moins de points quand on traîne, et zéro hors délai", async () => {
    const t = setup();
    let view = await t.game.quizStart(GID, "u1", "potes");
    view = await quizPlay(t, "u1", view, true, 800 + 9000);
    assert.ok(view.reveal!.points < 100 && view.reveal!.points >= 40);
    view = await quizPlay(t, "u1", view, true, 1800 + C.quiz.potes.questionMs + C.quiz.graceMs + 500);
    assert.equal(view.reveal!.correct, false);
    assert.equal(view.reveal!.choice, null);
    view = await quizPlay(t, "u1", view, false);
    assert.equal(view.reveal!.points, 0);
  });

  it("Portrait-robot : les indices coûtent des points, la photo attend son tour", async () => {
    const t = setup();
    let view = await t.game.quizStart(GID, "u2", "robot");
    assert.equal(view.question!.clues!.length, 1);
    assert.equal(view.question!.worth, 100);
    assert.ok(!JSON.stringify(view).includes("targetId"));
    await rejects(t.game.quizPhoto(GID, "u2", view.runId, 0), 403);
    const total = view.question!.cluesTotal!;
    for (let i = 1; i < total; i++) view = await t.game.quizClue(GID, "u2", view.runId);
    assert.equal(view.question!.clues!.length, total);
    assert.ok(view.question!.worth < 100);
    const photoClue = view.question!.clues!.find((c) => c.kind === "photo")!;
    assert.ok(photoClue.photo!.startsWith("/api/minigames/photo?"));
    assert.ok(!/c\d+/.test(photoClue.photo!.split("run=")[0]), "l'adresse de la photo ne contient pas l'identifiant de la carte");
    assert.match(await t.game.quizPhoto(GID, "u2", view.runId, 0), /^photos\//);
    await rejects(t.game.quizPhoto(GID, "u1", view.runId, 0), 404);
    // La question suivante n'a pas encore révélé sa photo.
    await rejects(t.game.quizPhoto(GID, "u2", view.runId, 1), 403);
    const worth = view.question!.worth;
    view = await quizPlay(t, "u2", view, true);
    assert.equal(view.reveal!.points, worth);
    assert.ok(view.reveal!.cardId);
  });

  it("ferme les quiz tant que le groupe est trop petit", async () => {
    const t = setup({ cards: 3 });
    await rejects(t.game.quizStart(GID, "u1", "potes"), 409);
    await rejects(t.game.hlStart(GID, "u1", false), 409);
    const state = await t.game.state(GID, "u1");
    assert.equal(state.pool.enough, false);
    assert.deepEqual(await t.game.badge(GID, "u1"), { free: 0, live: false });
  });
});

describe("serveur : Le Ring", () => {
  it("ouvre un combat par créneau, avec des cotes et sans résultat", async () => {
    const t = setup();
    const state = await t.game.state(GID, "u1");
    assert.equal(state.fights.length, 1);
    const f = state.fights[0];
    assert.equal(f.kind, "creneau");
    assert.equal(f.status, "open");
    assert.equal(f.winner, undefined);
    assert.equal(f.seed, undefined);
    assert.ok(f.odds[0] >= C.bets.minOdds && f.odds[1] >= C.bets.minOdds);
    const again = await t.game.state(GID, "u2");
    assert.equal(again.fights[0].id, f.id, "un seul combat par créneau");
  });

  it("encaisse la mise, puis paie le ticket gagnant une seule fois", async () => {
    const t = setup();
    const f = (await t.game.state(GID, "u1")).fights[0];
    const mine = await t.game.placeBet(GID, "u1", f.id, 0, 40);
    assert.deepEqual(mine.myBet, { side: 0, stake: 40, odds: f.odds[0], gain: Math.floor(40 * f.odds[0]), paid: undefined });
    assert.equal(await t.coins("u1"), 460);
    await t.game.placeBet(GID, "u2", f.id, 1, 40);
    await rejects(t.game.placeBet(GID, "u1", f.id, 1, 10), 409);
    assert.equal(await t.coins("u1"), 460, "un seul ticket par combat, la seconde mise n'est pas débitée");

    t.clock.set(f.revealAt + 100);
    const done = await t.game.fight(GID, "u1", f.id);
    assert.equal(done.status, "resolved");
    assert.ok(done.winner === 0 || done.winner === 1);
    const stored = (await t.store.get<Fight>(MK.fight(GID, f.id)))!;
    assert.equal(fight(stored.sides[0].cards, stored.sides[1].cards, stored.seed!).winner, done.winner, "le résultat se rejoue à l'identique avec la graine");
    const winner = done.winner === 0 ? "u1" : "u2";
    const loser = done.winner === 0 ? "u2" : "u1";
    const gain = Math.floor(40 * f.odds[done.winner!]);
    assert.equal(await t.coins(winner), 460 + gain);
    assert.equal(await t.coins(loser), 460);
    // Revoir le combat ne repaie pas.
    await t.game.fight(GID, "u2", f.id);
    await t.game.state(GID, "u1");
    assert.equal(await t.coins(winner), 460 + gain);
    const view = await t.game.fight(GID, winner, f.id);
    assert.equal(view.myBet!.paid, gain);
    assert.equal((await t.game.fight(GID, loser, f.id)).myBet!.paid, 0);
    const boards = await t.game.boards(GID);
    assert.deepEqual(boards.paris.map((e) => [e.uid, e.score]), [[winner, gain - 40], [loser, -40]]);
  });

  it("ferme les paris avant le combat", async () => {
    const t = setup();
    const f = (await t.game.state(GID, "u1")).fights[0];
    t.clock.set(f.closesAt + 10);
    await rejects(t.game.placeBet(GID, "u1", f.id, 0, 10), 409);
    const view = await t.game.fight(GID, "u1", f.id);
    assert.equal(view.status, "closed");
    assert.equal(view.winner, undefined);
    assert.equal(await t.coins("u1"), 500);
  });

  it("refuse les mises impossibles", async () => {
    const t = setup({ coins: 30 });
    const f = (await t.game.state(GID, "u1")).fights[0];
    await rejects(t.game.placeBet(GID, "u1", f.id, 0, 2), 400);
    await rejects(t.game.placeBet(GID, "u1", f.id, 0, 5000), 400);
    await rejects(t.game.placeBet(GID, "u1", f.id, 2, 10), 400);
    await rejects(t.game.placeBet(GID, "u1", f.id, 0, 50), 402);
    assert.equal(await t.coins("u1"), 30);
    assert.equal((await t.game.state(GID, "u1")).day.stakes, 0, "une mise refusée ne compte pas dans le plafond du jour");
    await rejects(t.game.placeBet(GID, "u1", "inconnu", 0, 10), 404);
  });

  it("plafonne les mises de la journée", async () => {
    const t = setup({ coins: 2000 });
    let staked = 0;
    for (let i = 0; i < 4; i++) {
      const view = await t.game.expressFight(GID, "u1");
      await t.game.placeBet(GID, "u1", view.id, 0, 100);
      staked += 100;
      t.clock.advance(C.bets.expressMs + C.bets.expressCooldownMs + 1000);
    }
    assert.equal(staked, C.bets.dailyStakeCap);
    const view = await t.game.expressFight(GID, "u1");
    await rejects(t.game.placeBet(GID, "u1", view.id, 0, 5), 429);
  });

  it("lance un combat express à la fois", async () => {
    const t = setup();
    const view = await t.game.expressFight(GID, "u1");
    assert.equal(view.kind, "express");
    assert.equal(view.revealAt - view.opensAt, C.bets.expressMs);
    assert.deepEqual(await t.game.badge(GID, "u2"), { free: 2, live: true });
    await rejects(t.game.expressFight(GID, "u2"), 409);
    t.clock.advance(C.bets.expressMs + C.bets.expressCooldownMs + 1);
    assert.equal((await t.game.badge(GID, "u2")).live, false);
    await t.game.expressFight(GID, "u2");
    const live = await t.game.live(GID, "u3");
    assert.ok(live.fights.some((x) => x.kind === "express" && x.status === "open"));
    assert.ok(live.fights.some((x) => x.kind === "express" && x.status === "resolved"));
  });

  it("efface le nom d'une carte retirée du jeu, même dans un combat déjà affiché", async () => {
    const t = setup();
    const f = await t.game.expressFight(GID, "u1");
    // Affiches montées à la main, pour ne pas dépendre du tirage : un duel, puis une mêlée.
    const cards = sampleCards();
    const [victim, rival, third, fourth] = [cards[0], cards[2], cards[4], cards[6]];
    const stored = (await t.store.get<Fight>(MK.fight(GID, f.id)))!;
    const side = (label: string, list: typeof cards) => ({ label, uid: null, cards: list.map(toFighter) });
    const duel: Fight = { ...stored, title: `${victim.nickname} contre ${rival.nickname}`, sides: [side(victim.nickname, [victim]), side(rival.nickname, [rival])] };
    await t.store.set(MK.fight(GID, f.id), duel);
    // La personne quitte le jeu : toutes ses cartes partent, pas seulement celle de l'affiche.
    t.store.base.cards.set(GID, cards.filter((c) => c.nickname !== victim.nickname));
    let view = await t.game.fight(GID, "u1", f.id);
    assert.equal(view.sides[0].cards[0].nickname, "Carte retirée");
    assert.equal(view.sides[0].label, "Carte retirée");
    assert.equal(view.sides[1].cards[0].nickname, rival.nickname, "l'autre coin ne change pas");
    assert.ok(!JSON.stringify(view).includes(victim.nickname));

    const melee: Fight = { ...stored, title: "Mêlée générale", sides: [side("Coin rouge", [victim, third]), side("Coin jaune", [rival, fourth])] };
    await t.store.set(MK.fight(GID, f.id), melee);
    view = await t.game.fight(GID, "u1", f.id);
    assert.deepEqual(view.sides[0].cards.map((c) => c.nickname), ["Carte retirée", third.nickname]);
    assert.equal(view.sides[0].label, "Coin rouge");
    assert.equal(view.title, "Mêlée générale");
    assert.ok(!JSON.stringify(view).includes(victim.nickname));

    const state = await t.game.state(GID, "u1");
    assert.ok(!JSON.stringify(state.journal).includes(victim.nickname), "le journal ne garde pas son nom non plus");
  });
});

/** Joue un passage complet à l'Arène avec les cinq premières cartes proposées. */
async function arenaRun(t: ReturnType<typeof setup>, uid: string): Promise<ArenaView> {
  let view = await t.game.arenaStart(GID, uid);
  while (view.status === "draft") view = await t.game.arenaPick(GID, uid, view.offer![0]);
  let guard = 0;
  while (view.status === "combats" && guard++ < 10) view = await t.game.arenaFight(GID, uid, view.picks.slice(0, 3).map((c) => c.id));
  return view;
}

describe("serveur : L'Arène", () => {
  it("fait drafter cinq cartes puis combattre jusqu'au bout", async () => {
    const t = setup();
    let view = await t.game.arenaStart(GID, "u1");
    assert.equal(view.status, "draft");
    assert.equal(view.fee, 0);
    assert.equal(view.offer!.length, 3);
    await rejects(t.game.arenaPick(GID, "u1", "carte-inconnue"), 400);
    for (let i = 0; i < 5; i++) {
      assert.equal(view.round, i);
      view = await t.game.arenaPick(GID, "u1", view.offer![i % 3]);
    }
    assert.equal(view.status, "combats");
    assert.equal(view.picks.length, 5);
    assert.equal(new Set(view.picks.map((c) => c.sourceId)).size, 5);
    assert.equal(view.opponent!.cards.length, 3);
    await rejects(t.game.arenaFight(GID, "u1", view.picks.slice(0, 2).map((c) => c.id)), 400);
    await rejects(t.game.arenaFight(GID, "u1", ["x", "y", "z"]), 400);
    let guard = 0;
    while (view.status === "combats" && guard++ < 10) {
      const lineup = view.picks.slice(0, 3).map((c) => c.id);
      const before = view;
      view = await t.game.arenaFight(GID, "u1", lineup);
      const last = view.lastFight!;
      const team = lineup.map((id) => before.picks.find((c) => c.id === id)!);
      assert.equal(fight(team, last.opponent.cards, last.seed).winner === 0, last.won, "le combat se rejoue à l'identique");
    }
    assert.equal(view.status, "fini");
    assert.ok(view.wins === C.arena.maxWins || view.losses === C.arena.maxLosses);
    assert.equal(view.outcome!.paid, C.arena.rewards[view.wins]);
    assert.equal(await t.coins("u1"), 500 + C.arena.rewards[view.wins]);
    assert.equal((await t.game.state(GID, "u1")).arena, null);
  });

  it("offre la première entrée, fait payer les suivantes, ferme après trois", async () => {
    const t = setup();
    const first = await arenaRun(t, "u2");
    let coins = 500 + first.outcome!.paid;
    assert.equal(await t.coins("u2"), coins);
    const state = await t.game.state(GID, "u2");
    assert.equal(state.day.arenaFree, false);
    for (let i = 0; i < 2; i++) {
      const view = await t.game.arenaStart(GID, "u2");
      assert.equal(view.fee, C.arena.fee);
      coins -= C.arena.fee;
      assert.equal(await t.coins("u2"), coins);
      const done = await t.game.arenaAbandon(GID, "u2");
      assert.equal(done.status, "fini");
      coins += done.outcome!.paid;
    }
    await rejects(t.game.arenaStart(GID, "u2"), 429);
    assert.equal(await t.coins("u2"), coins);
    t.clock.advance(DAY);
    assert.equal((await t.game.arenaStart(GID, "u2")).fee, 0);
  });

  it("reprend un passage en cours au lieu d'en facturer un autre", async () => {
    const t = setup();
    const a = await t.game.arenaStart(GID, "u3");
    const b = await t.game.arenaStart(GID, "u3");
    assert.equal(a.runId, b.runId);
    assert.equal((await t.game.state(GID, "u3")).arena!.runId, a.runId);
    await rejects(t.game.arenaFight(GID, "u3", []), 409);
  });

  it("refuse l'entrée payante sans jetons", async () => {
    const t = setup({ coins: 0 });
    const first = await t.game.arenaStart(GID, "u1");
    await t.game.arenaAbandon(GID, "u1");
    assert.equal(first.fee, 0);
    const coins = await t.coins("u1");
    assert.ok(coins < C.arena.fee);
    await rejects(t.game.arenaStart(GID, "u1"), 402);
    assert.equal((await t.game.state(GID, "u1")).day.arenaRuns, 1);
  });
});

/** Avance l'horloge jusqu'à la fin du direct et renvoie le tournoi soldé. */
async function finishTournament(t: ReturnType<typeof setup>, uid: string, view: TournamentView): Promise<TournamentView> {
  t.clock.set(view.endsAt! + 1000);
  return t.game.tournament(GID, uid, view.id);
}

describe("serveur : Le Tournoi", () => {
  it("encaisse les inscriptions et rembourse à l'annulation", async () => {
    const t = setup();
    let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 50, mode: "loterie", name: "  Coupe   du\u0007 Test " });
    assert.equal(view.name, "Coupe du Test");
    assert.equal(view.status, "attente");
    assert.equal(await t.coins("u1"), 450);
    view = await t.game.tournamentJoin(GID, "u2", view.id);
    await t.game.tournamentJoin(GID, "u2", view.id);
    assert.equal(await t.coins("u2"), 450, "s'inscrire deux fois ne débite qu'une fois");
    assert.equal(view.entrants.length, 2);
    assert.equal(view.pot, 100);
    await rejects(t.game.tournamentCreate(GID, "u3", { size: 4, fee: 0, mode: "loterie" }), 409);
    await rejects(t.game.tournamentStart(GID, "u2", view.id), 403);
    await rejects(t.game.tournamentCancel(GID, "u2", view.id), 403);
    view = await t.game.tournamentLeave(GID, "u2", view.id);
    assert.equal(await t.coins("u2"), 500);
    view = await t.game.tournamentCancel(GID, "u1", view.id);
    assert.equal(view.status, "annule");
    assert.equal(await t.coins("u1"), 500);
    await t.game.tournamentCreate(GID, "u3", { size: 4, fee: 0, mode: "loterie" });
  });

  it("annule et rembourse une salle d'attente oubliée", async () => {
    const t = setup();
    const view = await t.game.tournamentCreate(GID, "u1", { size: 8, fee: 20, mode: "loterie" });
    await t.game.tournamentJoin(GID, "u2", view.id);
    t.clock.advance(C.tournament.lobbyTtlMs + MINUTE);
    const state = await t.game.state(GID, "u3");
    assert.equal(state.tournaments.length, 0);
    assert.equal(await t.coins("u1"), 500);
    assert.equal(await t.coins("u2"), 500);
  });

  it("retransmet le tableau sans jamais annoncer un résultat en avance", async () => {
    const t = setup();
    let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 20, mode: "loterie" });
    await t.game.tournamentJoin(GID, "u2", view.id);
    await t.game.tournamentJoin(GID, "u3", view.id);
    view = await t.game.tournamentStart(GID, "u1", view.id);
    assert.equal(view.status, "direct");
    assert.equal(view.entrants.length, 4);
    assert.equal(view.entrants.filter((e) => e.bot).length, 1);
    assert.ok(view.entrants.every((e) => e.team.length === 3));
    assert.equal(view.pot, 3 * 20 + 3 * C.tournament.houseBonusPerHuman);
    assert.equal(view.matches.length, 3);
    // Au coup d'envoi : les demi-finales sont connues, pas leurs vainqueurs, et la finale est vide.
    for (const m of view.matches) {
      assert.equal(m.winner, null);
      assert.equal(m.seed, null);
      if (m.round === 0) assert.ok(m.a !== null && m.b !== null);
      else assert.deepEqual([m.a, m.b], [null, null]);
    }
    assert.equal(view.fights.length, 2);
    assert.ok(view.fights.every((f) => f.status === "open" && f.winner === undefined && f.seed === undefined));
    assert.ok(!JSON.stringify(view).includes('"winner":0') && !JSON.stringify(view).includes('"winner":1'));

    // Pari sur la première demi-finale.
    const semi = view.fights.find((f) => f.id === view.matches[0].fightId)!;
    await t.game.placeBet(GID, "u4", semi.id, 0, 50);
    assert.equal(await t.coins("u4"), 450);

    // Après la première révélation : un vainqueur connu, la finale toujours fermée.
    t.clock.set(view.matches[0].revealAt + 200);
    view = await t.game.tournament(GID, "u4", view.id);
    assert.ok(view.matches[0].winner !== null);
    assert.equal(view.matches[1].winner, null);
    assert.deepEqual([view.matches[2].a, view.matches[2].b], [null, null]);
    const paid = view.fights.find((f) => f.id === semi.id)!;
    assert.equal(paid.status, "resolved");
    assert.equal(paid.winner, view.matches[0].winner);
    assert.equal(await t.coins("u4"), 450 + (paid.winner === 0 ? Math.floor(50 * semi.odds[0]) : 0));
    await rejects(t.game.placeBet(GID, "u4", view.matches[2].fightId, 0, 10), 409);

    // Après les demi-finales : la finale ouvre aux paris.
    t.clock.set(view.matches[1].revealAt + 200);
    view = await t.game.tournament(GID, "u4", view.id);
    assert.ok(view.matches[2].a !== null && view.matches[2].b !== null);
    assert.equal(view.matches[2].winner, null);
    assert.equal(view.status, "direct");
    assert.equal(view.fights.length, 3);

    const coins = { u1: await t.coins("u1"), u2: await t.coins("u2"), u3: await t.coins("u3") };
    view = await finishTournament(t, "u1", view);
    assert.equal(view.status, "fini");
    assert.ok(view.matches.every((m) => m.winner !== null));
    assert.equal(view.prizes!.length, 2);
    const pot = 3 * 20 + 3 * C.tournament.houseBonusPerHuman;
    assert.deepEqual(view.prizes!.map((p) => p.rank), [1, 2]);
    for (const p of view.prizes!) {
      const share = p.rank === 1 ? pot - Math.floor(pot * 0.3) : Math.floor(pot * 0.3);
      if (p.uid) {
        assert.equal(p.coins, share);
        assert.equal(await t.coins(p.uid), coins[p.uid as "u1"] + share);
      } else assert.equal(p.coins, 0, "la maison ne touche rien");
    }
    // Revoir le tournoi ne repaie personne.
    const total = async () => (await t.coins("u1")) + (await t.coins("u2")) + (await t.coins("u3"));
    const before = await total();
    await t.game.tournament(GID, "u2", view.id);
    await t.game.state(GID, "u3");
    assert.equal(await total(), before);
    // Un nouveau tournoi peut ouvrir.
    await t.game.tournamentCreate(GID, "u2", { size: 4, fee: 0, mode: "loterie" });
  });

  it("joue le draft, et choisit à la place des retardataires", async () => {
    const t = setup();
    let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 0, mode: "draft" });
    await t.game.tournamentJoin(GID, "u2", view.id);
    view = await t.game.tournamentStart(GID, "u1", view.id);
    assert.equal(view.status, "draft");
    assert.equal(view.myDraft!.offer!.length, 3);
    assert.ok(view.entrants.filter((e) => e.uid && e.uid !== "u1").every((e) => e.team.length === 0), "les équipes des autres restent secrètes pendant le draft");
    await rejects(t.game.tournamentPick(GID, "u1", view.id, "carte-inconnue"), 400);
    await rejects(t.game.tournamentPick(GID, "u3", view.id, view.myDraft!.offer![0]), 403);
    for (let i = 0; i < 3; i++) view = await t.game.tournamentPick(GID, "u1", view.id, view.myDraft!.offer![0]);
    assert.equal(view.status, "draft", "on attend le second joueur");
    assert.equal(view.myDraft!.picks.length, 3);
    assert.equal(view.myDraft!.offer, null);
    // u2 ne choisit qu'une carte, puis le chrono tombe.
    let other = await t.game.tournament(GID, "u2", view.id);
    other = await t.game.tournamentPick(GID, "u2", view.id, other.myDraft!.offer![1]);
    t.clock.advance(C.tournament.draft.seconds * 1000 + 500);
    view = await t.game.tournament(GID, "u1", view.id);
    assert.equal(view.status, "direct");
    assert.ok(view.entrants.every((e) => e.team.length === 3));
    assert.equal(new Set(view.entrants.find((e) => e.uid === "u2")!.team.map((c) => c.sourceId)).size, 3);
  });

  it("lance le tableau dès que tout le monde a drafté", async () => {
    const t = setup();
    let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 0, mode: "draft" });
    view = await t.game.tournamentStart(GID, "u1", view.id);
    for (let i = 0; i < 3; i++) view = await t.game.tournamentPick(GID, "u1", view.id, view.myDraft!.offer![2]);
    assert.equal(view.status, "direct");
    assert.equal(view.myDraft, null);
  });

  it("aligne les meilleures cartes de chacun en mode « Mes cartes »", async () => {
    const t = setup();
    let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 0, mode: "equipe" });
    await t.game.tournamentJoin(GID, "u2", view.id);
    view = await t.game.tournamentStart(GID, "u1", view.id);
    const cards = sampleCards();
    for (const e of view.entrants.filter((x) => x.uid)) {
      assert.equal(e.team.length, 3);
      for (const c of e.team) assert.equal(cards.find((x) => x.id === c.sourceId)!.ownerId, e.uid);
    }
    const stored = (await t.store.get<Tournament>(MK.tournament(GID, view.id)))!;
    assert.equal(stored.matches.length, 3);
  });

  it("limite le bonus de la maison à trois tournois par jour", async () => {
    const t = setup();
    const pots: number[] = [];
    for (let i = 0; i < 4; i++) {
      let view = await t.game.tournamentCreate(GID, "u1", { size: 4, fee: 0, mode: "loterie" });
      view = await t.game.tournamentStart(GID, "u1", view.id);
      pots.push(view.pot);
      await finishTournament(t, "u1", view);
    }
    assert.deepEqual(pots, [10, 10, 10, 0]);
  });

  it("valide les réglages", async () => {
    const t = setup();
    await rejects(t.game.tournamentCreate(GID, "u1", { size: 5, fee: 0, mode: "loterie" }), 400);
    await rejects(t.game.tournamentCreate(GID, "u1", { size: 4, fee: 7, mode: "loterie" }), 400);
    await rejects(t.game.tournamentCreate(GID, "u1", { size: 4, fee: 0, mode: "inconnu" }), 400);
    await rejects(t.game.tournament(GID, "u1", "absent"), 404);
    const poor = setup({ coins: 10 });
    await rejects(poor.game.tournamentCreate(GID, "u1", { size: 4, fee: 50, mode: "loterie" }), 402);
    assert.equal(await poor.coins("u1"), 10);
  });
});

describe("serveur : duels, fidélité, préférences", () => {
  const duel = (a: string, b: string | null, score: [number, number], game = "pli") => ({ game, players: [{ uid: a }, b ? { uid: b } : { name: "Tonton  Michel" }], score });

  it("verse une prime de participation aux deux joueurs, trois fois par jour", async () => {
    const t = setup();
    for (let i = 0; i < 4; i++) {
      const res = await t.game.duelFinish(GID, "u1", duel("u1", "u2", i % 2 ? [3, 2] : [1, 4]));
      assert.deepEqual(res.coins, i < 3 ? { u1: C.duel.coins, u2: C.duel.coins } : { u1: 0, u2: 0 });
      t.clock.advance(30_000);
    }
    assert.equal(await t.coins("u1"), 500 + 3 * C.duel.coins);
    assert.equal(await t.coins("u2"), 500 + 3 * C.duel.coins);
    const boards = await t.game.boards(GID);
    assert.deepEqual(boards.duels, [{ a: "u1", b: "u2", aName: "Noé", bName: "Camille", aWins: 2, bWins: 2, draws: 0 }]);
  });

  it("accepte un invité sans compte, refuse les résultats bricolés", async () => {
    const t = setup();
    const res = await t.game.duelFinish(GID, "u1", duel("u1", null, [5, 3], "flash"));
    assert.deepEqual(res, { coins: { u1: C.duel.coins }, record: null });
    t.clock.advance(30_000);
    await rejects(t.game.duelFinish(GID, "u1", duel("u2", "u3", [3, 2])), 403);
    await rejects(t.game.duelFinish(GID, "u1", duel("u1", "u1", [3, 2])), 400);
    await rejects(t.game.duelFinish(GID, "u1", duel("u1", "u2", [9, 9])), 400);
    await rejects(t.game.duelFinish(GID, "u1", duel("u1", "u2", [4, 3], "flash")), 400);
    await rejects(t.game.duelFinish(GID, "u1", duel("u1", "u2", [3, 2], "poker")), 400);
    await t.game.duelFinish(GID, "u1", duel("u1", "u2", [3, 2]));
    await rejects(t.game.duelFinish(GID, "u1", duel("u1", "u2", [3, 2])), 429);
    const journal = (await t.game.state(GID, "u1")).journal.map((j) => j.text);
    assert.ok(journal.some((line) => line.includes("Tonton Michel")));
  });

  it("remplit la carte de fidélité et la paie à la dixième case", async () => {
    const t = setup();
    const events: MinigameEvent[] = [];
    setMinigamesEconomyHook((_gid, uid, ev) => {
      if (uid === "u1") events.push(ev);
    });
    try {
      let stamps = 0;
      let paid = 0;
      for (let day = 0; day < 3; day++) {
        for (let i = 0; i < 5; i++) {
          let view = await t.game.hlStart(GID, "u1", false);
          view = await hlPlay(t, "u1", view, false);
          if (view.outcome!.stamp) stamps++;
          paid += view.outcome!.loyaltyCoins;
        }
        const state = await t.game.state(GID, "u1");
        assert.equal(state.loyalty.today, C.loyalty.stampsPerDay);
        t.clock.advance(DAY);
      }
      assert.equal(stamps, 12, "quatre cases par jour au plus");
      assert.equal(paid, C.loyalty.coins);
      const state = await t.game.state(GID, "u1");
      assert.equal(state.loyalty.stamps, 2);
      assert.equal(state.loyalty.completed, 1);
      assert.equal(await t.coins("u1"), 500 + C.loyalty.coins);
      assert.equal(events.length, 12, "une partie compte pour la progression quand elle remplit une case");
      assert.ok(events.every((e) => e.kind === "minigame.played"));
      assert.equal(new Set(events.map((e) => e.id)).size, 12, "chaque partie a son identifiant");
    } finally {
      setMinigamesEconomyHook(null);
    }
  });

  it("plafonne ce que les paris gagnés rapportent à la progression", async () => {
    const t = setup({ coins: 2000 });
    const won: Record<string, number> = { u1: 0, u2: 0 };
    const told: Record<string, number> = { u1: 0, u2: 0 };
    setMinigamesEconomyHook((_gid, uid, ev) => {
      if (ev.kind === "bet.won") told[uid]++;
    });
    try {
      // Sept combats, un joueur dans chaque coin : l'un des deux gagne au moins quatre fois.
      for (let i = 0; i < 7; i++) {
        const f = await t.game.expressFight(GID, "u1");
        await t.game.placeBet(GID, "u1", f.id, 0, 5);
        await t.game.placeBet(GID, "u2", f.id, 1, 5);
        t.clock.advance(C.bets.expressMs + C.bets.expressCooldownMs + 1000);
        const done = await t.game.fight(GID, "u1", f.id);
        won[done.winner === 0 ? "u1" : "u2"]++;
      }
      assert.equal(won.u1 + won.u2, 7);
      for (const uid of ["u1", "u2"]) assert.equal(told[uid], Math.min(won[uid], C.economyCaps["bet.won"]), `${uid} : ${won[uid]} paris gagnés`);
      assert.ok(Math.max(told.u1, told.u2) === C.economyCaps["bet.won"]);
    } finally {
      setMinigamesEconomyHook(null);
    }
  });

  it("prévient les autres joueurs sans faire sonner les téléphones à chaque combat", async () => {
    const t = setup();
    const sent: { uid: string; kind: string; path?: string }[] = [];
    setMinigamesNotifyHook((_gid, uid, kind, _text, path) => {
      sent.push({ uid, kind, path });
    });
    try {
      const first = await t.game.expressFight(GID, "u1");
      assert.deepEqual(sent.map((n) => n.uid).sort(), ["u2", "u3", "u4"], "tout le groupe sauf celui qui lance");
      assert.ok(sent.every((n) => n.kind === "minigames.live" && n.path === `/ring/${first.id}`), "l'alerte ouvre le combat");
      t.clock.advance(C.bets.expressMs + C.bets.expressCooldownMs + 1000);
      await t.game.expressFight(GID, "u2");
      assert.equal(sent.length, 3, "le deuxième combat de la soirée ne renvoie pas d'alerte");
      t.clock.advance(C.notify.expressEveryS * 1000);
      await t.game.expressFight(GID, "u3");
      assert.equal(sent.length, 6);

      sent.length = 0;
      const lobby = await t.game.tournamentCreate(GID, "u1", { name: "Coupe du salon", size: 4, fee: 0, mode: "loterie" });
      assert.deepEqual(sent.map((n) => n.uid).sort(), ["u2", "u3", "u4"]);
      assert.ok(sent.every((n) => n.path === `/tournoi/${lobby.id}`));
    } finally {
      setMinigamesNotifyHook(null);
    }
  });

  it("ne casse pas la partie si le module économie plante", async () => {
    const t = setup();
    setMinigamesEconomyHook(() => {
      throw new Error("panne");
    });
    const silence = console.error;
    console.error = () => {};
    try {
      let view = await t.game.hlStart(GID, "u1", false);
      view = await hlPlay(t, "u1", view, true);
      view = await t.game.hlCash(GID, "u1", view.runId);
      assert.equal(view.status, "cashed");
      assert.equal(await t.coins("u1"), 501);
    } finally {
      console.error = silence;
      setMinigamesEconomyHook(null);
    }
  });

  it("retire des mini-jeux les cartes d'un joueur qui le demande", async () => {
    const t = setup();
    const before = await t.game.pool(GID);
    assert.equal(before.cards.length, 16);
    assert.ok(before.cards.every((c) => c.photo === `/api/photo/${c.id}?g=${GID}`), "les photos passent par la route privée de la base");
    const res = await t.game.setPrefs(GID, "u2", { optOut: true });
    assert.equal(res.optOut, true);
    const after = await t.game.pool(GID);
    assert.ok(after.cards.every((c) => c.subjectUserId !== "u2"));
    assert.ok(after.cards.length < 16);
    assert.equal((await t.game.state(GID, "u2")).prefs.optOut, true);
    await t.game.setPrefs(GID, "u2", { optOut: false });
    assert.equal((await t.game.pool(GID)).cards.length, 16);
  });

  it("écarte les cartes signalées ou en attente d'accord", async () => {
    const t = setup();
    const cards = sampleCards();
    cards[0].reported = true;
    t.store.base.cards.set(GID, cards);
    t.store.base.hidden.set(GID, new Set(["c1"]));
    const pool = await t.game.pool(GID);
    assert.ok(!pool.cards.some((c) => c.id === "c0" || c.id === "c1"));
    assert.equal(pool.cards.length, 14);
  });

  it("rassemble l'état de la salle", async () => {
    const t = setup();
    const state = await t.game.state(GID, "u1");
    assert.deepEqual(state.me, { id: "u1", username: "Noé", coins: 500 });
    assert.equal(state.members.length, 4);
    assert.deepEqual(state.pool, { cards: 16, people: 12, enough: true, arena: true });
    assert.equal(state.day.arcadeCap, C.arcadeDailyCap);
    assert.equal(state.day.arenaFree, true);
    assert.equal(state.daily.played, false);
    assert.equal(state.loyalty.target, C.loyalty.stamps);
    assert.deepEqual(await t.game.badge(GID, "u1"), { free: 2, live: false });
    await rejects(t.game.state(GID, "intrus"), 403);
  });

  it("tient la journée de jeu jusqu'à 6 h du matin", async () => {
    const t = setup();
    // 20 h UTC le 16 décembre : 21 h à Paris. À 3 h du matin, c'est encore la même journée de jeu.
    const first = await t.game.hlStart(GID, "u1", true);
    await t.game.hlGuess(GID, "u1", first.runId, "plus");
    t.clock.advance(6 * HOUR);
    await rejects(t.game.hlStart(GID, "u1", true), 409);
    t.clock.advance(3 * HOUR);
    await t.game.hlStart(GID, "u1", true);
  });
});

describe("serveur : cartes dupliquées et petits groupes", () => {
  it("fonctionne avec six cartes", async () => {
    const clock = fakeClock();
    const store = new MemoryStore(clock.now);
    store.seed(GID, MEMBERS.map((m) => ({ ...m, coins: 300 })), Array.from({ length: 6 }, (_, i) => makeCard(i)));
    const game = createService({ store, now: clock.now });
    const t = { clock, store, game, coins: async (uid: string) => (await store.member(GID, uid))!.coins };
    const done = await arenaRun(t, "u1");
    assert.equal(done.status, "fini");
    assert.equal(new Set(done.picks.map((c) => c.sourceId)).size, 5, "jamais deux fois la même carte dans un draft");
    let view = await game.tournamentCreate(GID, "u1", { size: 8, fee: 0, mode: "draft" });
    view = await game.tournamentStart(GID, "u1", view.id);
    clock.advance(C.tournament.draft.seconds * 1000 + 1);
    view = await game.tournament(GID, "u1", view.id);
    assert.equal(view.status, "direct");
    assert.equal(view.matches.length, 7);
    view = await finishTournament(t, "u1", view);
    assert.equal(view.status, "fini");
    assert.equal(view.prizes!.length, 4);
  });
});
