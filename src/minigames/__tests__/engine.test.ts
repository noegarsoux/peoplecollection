import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { rarityOf } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { TOURNEE_RULES, fill } from "../copy.ts";
import { oddsFor, payoutOf, proposeFight, validStake, winProbability } from "../engine/bets.ts";
import { playBracket, potOf, prizeSplit, ranking, winnerOf } from "../engine/bracket.ts";
import { arenaReward, autoPick, draftOffers, houseTeam, scaled, wildTeam } from "../engine/draft.ts";
import { fight } from "../engine/fight.ts";
import { buildSequence, candidateRules, matchesRule, pickRule, ruleLabel, slotMs } from "../engine/flash.ts";
import { buildHlSteps, hlNextSafe, hlPot, hlSecured, judgeHl } from "../engine/hl.ts";
import { dealPli, newPli, playPli, pliWinner } from "../engine/pli.ts";
import { countPeople, eligibleCards, personKeyOf, statValue, toFighter } from "../engine/pool.ts";
import { buildPotesQuiz, buildRobotQuiz, potesPoints, quizCoins, robotPoints } from "../engine/quiz.ts";
import { drawTournee, newMemory, playerOnCard, sipsFor, softened, unit } from "../engine/tournee.ts";
import { gameDayKey, gameWeekKey, previousDayKey } from "../time.ts";
import type { Entrant, Side } from "../types.ts";
import { randomOf } from "../util.ts";
import { MEMBERS, makeCard, sampleCards } from "./fixtures.ts";

const cards = sampleCards();
const byId = new Map(cards.map((c) => [c.id, c]));
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

describe("journée de jeu", () => {
  it("coupe la journée à 6 h, heure de Paris", () => {
    assert.equal(gameDayKey(Date.UTC(2026, 11, 16, 4, 30)), "2026-12-15"); // 5 h 30 à Paris en hiver
    assert.equal(gameDayKey(Date.UTC(2026, 11, 16, 5, 30)), "2026-12-16"); // 6 h 30
    assert.equal(gameDayKey(Date.UTC(2026, 6, 1, 3, 30)), "2026-06-30"); // 5 h 30 à Paris en été
    assert.equal(gameDayKey(Date.UTC(2026, 6, 1, 4, 30)), "2026-07-01");
  });
  it("connaît la veille et la semaine", () => {
    assert.equal(previousDayKey("2026-03-01"), "2026-02-28");
    assert.equal(previousDayKey("2027-01-01"), "2026-12-31");
    assert.equal(gameWeekKey(Date.UTC(2026, 11, 16, 12)), "2026-W51");
  });
});

describe("cartes admises", () => {
  it("écarte les cartes signalées, masquées, et celles des joueurs qui ont refusé", () => {
    const list = [makeCard(0), makeCard(1, { reported: true }), makeCard(2), makeCard(3)];
    const out = eligibleCards(list, { hiddenIds: new Set(["c2"]), optedOut: new Set(["u3"]) });
    assert.deepEqual(out.map((c) => c.id), ["c0"]);
  });
  it("compte des personnes, pas des cartes", () => {
    const twice = [makeCard(1), makeCard(1, { id: "bis", nickname: "juju" }), makeCard(2)];
    assert.equal(countPeople(twice), 2);
    assert.equal(personKeyOf({ nickname: "Élo-Die " }), "n:elodie");
  });
  it("affiche les PV du combat", () => {
    const c = makeCard(0, { xp: 0, holo: false });
    assert.equal(statValue(c, "pv"), c.stats.pv * 3);
    assert.equal(statValue(c, "atk"), c.stats.atk);
  });
});

describe("Quitte ou double", () => {
  it("construit une série enchaînée et reproductible", () => {
    const a = buildHlSteps(cards, 42, 40);
    const b = buildHlSteps(cards, 42, 40);
    assert.deepEqual(a, b);
    assert.equal(a.length, 40);
    for (let i = 0; i < a.length; i++) {
      const s = a[i];
      assert.notEqual(s.left, s.right);
      if (i > 0) assert.equal(s.left, a[i - 1].right, "la carte de droite devient celle de gauche");
      assert.equal(s.leftValue, statValue(byId.get(s.left)!, s.stat));
      assert.equal(s.rightValue, statValue(byId.get(s.right)!, s.stat));
    }
    assert.notDeepEqual(buildHlSteps(cards, 43, 40), a);
  });
  it("fonctionne avec deux cartes seulement", () => {
    const steps = buildHlSteps(cards.slice(0, 2), 7, 10);
    assert.equal(steps.length, 10);
    assert.deepEqual(buildHlSteps(cards.slice(0, 1), 7, 10), []);
  });
  it("juge les choix, égalité comprise", () => {
    assert.equal(judgeHl({ leftValue: 10, rightValue: 12 }, "plus"), true);
    assert.equal(judgeHl({ leftValue: 10, rightValue: 12 }, "moins"), false);
    assert.equal(judgeHl({ leftValue: 10, rightValue: 9 }, "moins"), true);
    assert.equal(judgeHl({ leftValue: 10, rightValue: 10 }, "plus"), true);
    assert.equal(judgeHl({ leftValue: 10, rightValue: 10 }, "moins"), true);
  });
  it("calcule la cagnotte et les paliers", () => {
    assert.equal(hlPot(0), 0);
    assert.equal(hlPot(5), 9);
    assert.equal(hlPot(10), 30);
    assert.equal(hlSecured(4), 0);
    assert.equal(hlSecured(7), 9);
    assert.equal(hlSecured(10), 30);
    assert.equal(hlNextSafe(0), 5);
    assert.equal(hlNextSafe(7), 10);
    // Le plafond du jour doit rester atteignable sans être dépassé trop vite.
    assert.ok(hlPot(14) <= C.arcadeDailyCap && hlPot(15) > C.arcadeDailyCap);
  });
});

describe("Quiz des potes", () => {
  it("pose huit questions valides et reproductibles", () => {
    const quiz = buildPotesQuiz(cards, MEMBERS, 99);
    assert.deepEqual(buildPotesQuiz(cards, MEMBERS, 99), quiz);
    assert.equal(quiz.length, C.quiz.potes.questions);
    quiz.forEach((q, i) => {
      assert.ok(q.options.length >= 2 && q.options.length <= 4);
      assert.ok(q.options.some((o) => o.id === q.answer), "la bonne réponse est proposée");
      assert.equal(new Set(q.options.map((o) => o.id)).size, q.options.length);
      assert.equal(new Set(q.options.map((o) => norm(o.label))).size, q.options.length, "pas deux propositions identiques");
      if (i > 0) assert.notEqual(q.kind, quiz[i - 1].kind, "jamais deux fois le même genre de question d'affilée");
    });
  });
  it("ne cite jamais le surnom à deviner", () => {
    for (let seed = 1; seed <= 30; seed++) {
      for (const q of buildPotesQuiz(cards, MEMBERS, seed)) {
        if (q.kind !== "roast" && q.kind !== "titre") continue;
        const answer = q.options.find((o) => o.id === q.answer)!;
        assert.ok(!norm(q.quote!).includes(norm(answer.label)), `${q.quote} / ${answer.label}`);
        const card = byId.get(answer.cardId!)!;
        assert.equal(q.kind === "roast" ? card.flavor : card.title, q.quote);
      }
    }
  });
  it("donne la bonne réponse aux questions de stats, de type et de rareté", () => {
    let seen = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const q of buildPotesQuiz(cards, MEMBERS, seed)) {
        const answer = q.options.find((o) => o.id === q.answer)!;
        if (q.kind === "type") assert.equal(answer.label, byId.get(q.cardIds![0])!.type);
        if (q.kind === "rarete") assert.equal(answer.label, rarityOf(byId.get(q.cardIds![0])!.rarity).label);
        if (q.kind === "proprio") assert.equal(answer.label, MEMBERS.find((m) => m.id === byId.get(q.cardIds![0])!.ownerId)!.username);
        if (q.kind === "photographe") assert.equal(answer.label, MEMBERS.find((m) => m.id === byId.get(q.cardIds![0])!.creatorId)!.username);
        if (q.kind === "top") {
          const stat = (["pv", "atk", "def", "vit"] as const).find((s) => q.prompt.includes({ pv: "PV", atk: "ATQ", def: "DEF", vit: "VIT" }[s]))!;
          const values = q.options.map((o) => statValue(byId.get(o.cardId!)!, stat));
          assert.equal(statValue(byId.get(answer.cardId!)!, stat), Math.max(...values));
          assert.equal(values.filter((v) => v === Math.max(...values)).length, 1, "un seul maximum");
        }
        seen++;
      }
    }
    assert.ok(seen > 200);
  });
  it("s'adapte à un groupe minuscule", () => {
    const tiny = cards.slice(0, 3);
    const quiz = buildPotesQuiz(tiny, MEMBERS, 5);
    for (const q of quiz) assert.ok(!["roast", "titre", "top"].includes(q.kind), "pas de question à quatre personnes avec trois personnes");
    assert.deepEqual(buildRobotQuiz(tiny, 5), []);
  });
  it("compte les points à la vitesse", () => {
    assert.equal(potesPoints(0), 100);
    assert.equal(potesPoints(2000), 100);
    assert.equal(potesPoints(12_000), 40);
    assert.equal(potesPoints(60_000), 40);
    assert.ok(potesPoints(5000) > potesPoints(9000));
    assert.deepEqual(quizCoins("potes", 800, 8, 8), { coins: 25, perfect: true });
    assert.deepEqual(quizCoins("potes", 390, 5, 8), { coins: 9, perfect: false });
  });
});

describe("Portrait-robot", () => {
  it("fait identifier des personnes différentes, avec des indices qui ne les nomment pas", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const quiz = buildRobotQuiz(cards, seed);
      assert.ok(quiz.length > 0 && quiz.length <= C.quiz.robot.targets);
      const people = quiz.map((q) => personKeyOf(byId.get(q.targetId!)!));
      assert.equal(new Set(people).size, people.length);
      for (const q of quiz) {
        const target = byId.get(q.targetId!)!;
        assert.equal(q.options.find((o) => o.id === q.answer)!.label, target.nickname);
        assert.equal(q.options.length, 4);
        assert.ok(q.clues!.length >= 3 && q.clues!.length <= C.quiz.robot.points.length);
        for (const clue of q.clues!) if ("text" in clue) assert.ok(!norm(clue.text).includes(norm(target.nickname)), clue.text);
        // Les propositions ne portent pas d'identifiant de carte : rien ne trahit la cible.
        for (const o of q.options) assert.equal(o.cardId, undefined);
      }
    }
  });
  it("paie mieux quand on demande moins d'indices", () => {
    assert.equal(robotPoints(1), 100);
    assert.equal(robotPoints(0), 100);
    assert.equal(robotPoints(6), 15);
    assert.equal(robotPoints(99), 15);
    assert.deepEqual(quizCoins("robot", 500, 5, 5), { coins: 25, perfect: true });
  });
});

describe("Le Ring", () => {
  const side = (ids: string[], label = "x"): Side => ({ label, cards: ids.map((id) => toFighter(byId.get(id)!)) });

  it("ne propose jamais une cote au-dessus du juste prix", () => {
    for (let p = 0.02; p < 0.99; p += 0.01) {
      const [a, b] = oddsFor(p);
      for (const [odds, q] of [[a, p], [b, 1 - p]] as const) {
        assert.ok(odds >= C.bets.minOdds && odds <= C.bets.maxOdds);
        // Seule exception : le plancher de ×1,02 sur un favori quasi certain.
        if (odds > C.bets.minOdds) assert.ok(odds <= 1 / q + 1e-9, `p=${q} cote=${odds}`);
        if (odds > C.bets.minOdds) assert.ok(q * odds < 1, "aucun pari gagnant en moyenne");
      }
    }
    assert.deepEqual(oddsFor(0.5), [1.88, 1.88]);
  });
  it("estime une probabilité strictement entre 0 et 1", () => {
    const strong = side(["c12", "c10", "c6"]);
    const weak = side(["c0", "c4", "c7"]);
    const p = winProbability(strong, weak, 123, 120);
    assert.ok(p > 0.5 && p < 1, String(p));
    const q = winProbability(weak, strong, 123, 120);
    assert.ok(q > 0 && q < 0.5, String(q));
  });
  it("valide les mises et calcule les gains", () => {
    assert.equal(validStake(4), null);
    assert.equal(validStake(5), 5);
    assert.equal(validStake(100), 100);
    assert.equal(validStake(101), null);
    assert.equal(validStake("abc"), null);
    assert.equal(validStake(-20), null);
    assert.equal(validStake(12.9), 12);
    assert.equal(payoutOf(10, 2.37), 23);
    assert.equal(payoutOf(100, 1.02), 102);
  });
  it("tire une affiche jouable et reproductible", () => {
    const names = Object.fromEntries(MEMBERS.map((m) => [m.id, m.username]));
    for (let seed = 1; seed <= 25; seed++) {
      const made = proposeFight(cards, names, seed)!;
      assert.ok(made, "une affiche");
      assert.ok(made.title.length > 3 && !made.title.includes("{"));
      for (const s of made.sides) assert.ok(s.cards.length >= 1 && s.cards.length <= 3);
      const ids = [...made.sides[0].cards, ...made.sides[1].cards].map((c) => c.id);
      assert.equal(new Set(ids).size, ids.length, "une carte ne se bat pas contre elle-même");
      assert.deepEqual(made.odds, oddsFor(made.p));
    }
    assert.deepEqual(proposeFight(cards, names, 7), proposeFight(cards, names, 7));
    assert.equal(proposeFight(cards.slice(0, 1), names, 7), null);
  });
  it("garde des combats plutôt indécis", () => {
    const names = Object.fromEntries(MEMBERS.map((m) => [m.id, m.username]));
    let balanced = 0;
    for (let seed = 100; seed < 140; seed++) if (Math.abs(proposeFight(cards, names, seed)!.p - 0.5) <= 0.3) balanced++;
    assert.ok(balanced >= 30, `${balanced} affiches équilibrées sur 40`);
  });
});

describe("draft et Arène", () => {
  it("propose trois cartes de personnes différentes, sans redite d'un tour à l'autre", () => {
    const offers = draftOffers(cards, 5, C.arena.picks, C.arena.offersPerPick);
    assert.equal(offers.length, 5);
    const all = offers.flat();
    assert.equal(new Set(all).size, all.length);
    for (const round of offers) {
      assert.equal(round.length, 3);
      assert.equal(new Set(round.map((id) => personKeyOf(byId.get(id)!))).size, 3);
    }
    assert.deepEqual(draftOffers(cards, 5, 5, 3), offers);
  });
  it("complète quand le groupe est petit", () => {
    const offers = draftOffers(cards.slice(0, 4), 5, 5, 3);
    for (const round of offers) {
      assert.equal(round.length, 3);
      assert.equal(new Set(round).size, 3);
    }
  });
  it("dose les équipes sauvages", () => {
    const base = toFighter(cards[0]);
    const up = scaled(base, 1.15);
    assert.ok(up.stats.atk > base.stats.atk);
    const team = wildTeam(cards, 3, 0, new Set(["c0", "c1"]));
    assert.equal(team.cards.length, 3);
    for (const c of team.cards) {
      assert.ok(c.id.startsWith("wild-"));
      assert.ok(!["c0", "c1"].includes(c.sourceId!));
    }
    const house = houseTeam(11, 1);
    assert.equal(house.length, 3);
    assert.ok(house.every((c) => c.bot));
    assert.equal(wildTeam(cards.slice(0, 2), 3, 0).cards.length, 3, "la maison complète un groupe trop petit");
  });
  it("paie selon les victoires", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(arenaReward), [5, 15, 30, 55, 85, 130, 130]);
    assert.equal(autoPick([cards[0], cards[12]])!.id, "c12");
    assert.equal(autoPick([]), null);
  });
});

describe("tournoi", () => {
  const entrants = (n: number): Entrant[] =>
    Array.from({ length: n }, (_, i) => ({ id: `e${i}`, uid: i < 3 ? `u${i + 1}` : null, name: `Équipe ${i}`, team: cards.slice(i * 2, i * 2 + 2).map(toFighter), joinedAt: i }));
  const ids = (round: number, index: number) => ({ matchId: `m${round}-${index}`, fightId: `f${round}-${index}` });

  for (const size of [4, 8]) {
    it(`joue un tableau de ${size}`, () => {
      const list = entrants(size);
      const matches = playBracket(list, 77, 1_000_000, ids);
      assert.equal(matches.length, size - 1);
      assert.deepEqual(playBracket(list, 77, 1_000_000, ids), matches);
      const first = matches.filter((m) => m.round === 0);
      assert.deepEqual([...first.flatMap((m) => [m.a, m.b])].sort((x, y) => x - y), list.map((_, i) => i));
      // Les vainqueurs avancent dans l'ordre du tableau.
      const rounds = Math.log2(size);
      for (let r = 1; r < rounds; r++) {
        const prev = matches.filter((m) => m.round === r - 1);
        const cur = matches.filter((m) => m.round === r);
        cur.forEach((m, i) => {
          assert.equal(m.a, winnerOf(prev[2 * i]));
          assert.equal(m.b, winnerOf(prev[2 * i + 1]));
        });
      }
      // Les résultats correspondent au moteur de combat, avec la graine du match.
      for (const m of matches) assert.equal(fight(list[m.a].team, list[m.b].team, m.seed).winner, m.winner);
      // La retransmission avance dans le temps, et les paris d'un tour ouvrent à la fin du précédent.
      for (let i = 1; i < matches.length; i++) assert.ok(matches[i].revealAt > matches[i - 1].revealAt);
      assert.equal(matches[0].revealAt, 1_000_000 + C.tournament.pacing.firstRevealMs);
      for (const m of matches) {
        assert.ok(m.opensAt < m.revealAt);
        if (m.round > 0) assert.equal(m.opensAt, Math.max(...matches.filter((x) => x.round === m.round - 1).map((x) => x.revealAt)));
      }
      const rank = ranking(matches);
      assert.equal(rank.length, 4);
      assert.equal(new Set(rank).size, 4);
      assert.equal(rank[0], winnerOf(matches[matches.length - 1]));
    });
  }
  it("partage la cagnotte sans perdre un jeton", () => {
    assert.deepEqual(prizeSplit(100, 4), [70, 30]);
    assert.equal(prizeSplit(101, 8).reduce((a, b) => a + b, 0), 101);
    assert.deepEqual(prizeSplit(0, 4), [0, 0]);
    assert.deepEqual(potOf(20, 3, true), { pot: 90, bonus: 30 });
    assert.deepEqual(potOf(20, 3, false), { pot: 60, bonus: 0 });
    assert.throws(() => playBracket(entrants(3), 1, 0, ids));
  });
});

describe("Le Pli", () => {
  const lookup = (id: string) => byId.get(id);
  it("distribue deux mains distinctes", () => {
    const [a, b] = dealPli(cards, 9);
    assert.equal(a.length, 5);
    assert.equal(b.length, 5);
    assert.equal(new Set([...a, ...b]).size, 10);
    const [x, y] = dealPli(cards.slice(0, 7), 9);
    assert.equal(x.length, 3);
    assert.equal(y.length, 3);
  });
  it("se joue jusqu'au bout", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rand = randomOf(seed);
      let state = newPli(dealPli(cards, seed), seed);
      let guard = 0;
      while (!state.done && guard++ < 50) {
        const hand = state.hands[state.turn];
        state = playPli(state, state.turn, hand[Math.floor(rand() * hand.length)], lookup);
      }
      assert.ok(state.done);
      assert.equal(state.history.length, 5);
      assert.equal(state.score[0] + state.score[1], 5);
      assert.ok(pliWinner(state) !== null);
      for (const t of state.history) {
        assert.equal(t.values[0], statValue(byId.get(t.cards[0])!, t.stat));
        if (t.tie) assert.equal(t.winner, t.leader);
        else assert.equal(t.winner, t.values[0] > t.values[1] ? 0 : 1);
      }
    }
  });
  it("refuse les coups interdits", () => {
    const state = newPli(dealPli(cards, 3), 3);
    const other = (1 - state.turn) as 0 | 1;
    assert.equal(playPli(state, other, state.hands[other][0], lookup), state, "pas son tour");
    assert.equal(playPli(state, state.turn, state.hands[other][0], lookup), state, "carte de l'adversaire");
    assert.equal(pliWinner(state), null);
  });
});

describe("Flash", () => {
  it("ne garde que des consignes jouables", () => {
    const rules = candidateRules(cards);
    assert.ok(rules.length >= 5);
    for (const rule of rules) {
      const share = cards.filter((c) => matchesRule(rule, c)).length / cards.length;
      assert.ok(share >= 0.12 && share <= 0.6, `${ruleLabel(rule)} : ${share}`);
      assert.ok(!ruleLabel(rule).includes("{"));
    }
  });
  it("construit une suite où l'attente reste courte", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const rand = randomOf(seed);
      const rule = pickRule(cards, rand);
      const seq = buildSequence(cards, rule, rand, 40);
      assert.equal(seq.length, 40);
      assert.equal(seq[0].match, false, "jamais la bonne carte en premier");
      let gap = 0;
      for (const slot of seq) {
        assert.equal(matchesRule(rule, byId.get(slot.cardId)!), slot.match);
        gap = slot.match ? 0 : gap + 1;
        assert.ok(gap <= C.duel.reflex.maxGap);
      }
    }
  });
  it("accélère jusqu'à un plancher", () => {
    assert.equal(slotMs(0), C.duel.reflex.startMs);
    assert.ok(slotMs(5) < slotMs(0));
    assert.equal(slotMs(500), C.duel.reflex.minMs);
  });
});

describe("La Tournée", () => {
  const players = [{ name: "Noé", uid: "u1" }, { name: "Camille", uid: "u2" }, { name: "Mamie Turbo" }];
  it("limite les gorgées à trois", () => {
    assert.deepEqual(["commune", "peu-commune", "rare", "epique", "legendaire", "mythique"].map((r) => sipsFor({ rarity: r as any })), [1, 1, 2, 2, 3, 3]);
    assert.equal(unit(1, false), "1 gorgée");
    assert.equal(unit(2, false), "2 gorgées");
    assert.equal(unit(2, true), "2 points de gage");
  });
  it("reconnaît la personne de la carte quand elle est à table", () => {
    assert.equal(playerOnCard(byId.get("c1")!, players), 1, "Juju est le joueur u2");
    assert.equal(playerOnCard(byId.get("c7")!, players), 2, "par le nom pour quelqu'un sans compte");
    assert.equal(playerOnCard(byId.get("c0")!, players), null);
  });
  it("tire une règle complète pour chaque carte", () => {
    const memory = newMemory();
    const rand = randomOf(4);
    let royalties = 0;
    let jokers = 0;
    for (let turn = 0; turn < 120; turn++) {
      const card = cards[turn % cards.length];
      const draw = drawTournee(card, players, turn % players.length, rand, false, memory);
      assert.ok(draw.text.length > 10);
      assert.ok(!/\{\w+\}/.test(draw.text + draw.extras.join(" ")), draw.text);
      assert.ok(draw.sips >= 1 && draw.sips <= C.apero.maxSipsPerRule);
      if (draw.royaltiesTo !== null) royalties++;
      if (draw.joker) jokers++;
    }
    assert.ok(royalties > 0 && jokers > 0);
  });
  it("ne sert pas deux fois de suite la même règle pour un type", () => {
    const memory = newMemory();
    const rand = randomOf(8);
    let last = "";
    for (let i = 0; i < 30; i++) {
      const draw = drawTournee(cards[0], players, 0, rand, false, memory);
      assert.notEqual(draw.ruleId, last);
      last = draw.ruleId;
    }
  });
  it("a une version sans alcool qui ne parle plus de boire", () => {
    const alcohol = /gorg[ée]e|\bboi[st]\b|trinqu|verre/i;
    for (const [type, rules] of Object.entries(TOURNEE_RULES)) {
      for (const rule of rules) {
        const text = softened(fill(rule.text, { joueur: "A", carte: "B", n: unit(2, false), tirage: "C" }));
        assert.ok(!alcohol.test(text), `${type}/${rule.id} : ${text}`);
      }
    }
    const memory = newMemory();
    const rand = randomOf(15);
    for (let turn = 0; turn < 80; turn++) {
      const draw = drawTournee(cards[turn % cards.length], players, turn % 3, rand, true, memory);
      assert.ok(!alcohol.test(draw.text + " " + draw.extras.join(" ")), draw.text + " " + draw.extras.join(" "));
    }
  });
});
