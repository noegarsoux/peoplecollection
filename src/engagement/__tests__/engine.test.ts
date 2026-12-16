import { test } from "node:test";
import assert from "node:assert/strict";
import {
  computeRecap,
  dexProgress,
  funnyScore,
  funnyTiersToPay,
  liveStreak,
  milestonesToPay,
  overtaken,
  personKeyOf,
  pickWanted,
  streakInDanger,
  updateRafale,
  updateStreak,
  wantedShare,
  type CardLite,
} from "../engine";
import { COPY, fill } from "../copy";
import { gameDayKey, isSoiree } from "../time";

// 16 déc. 2026, Paris = UTC+1
const paris = (d: string, h: number, m = 0) => Date.UTC(2026, 11, Number(d), h - 1, m);

test("journée de jeu : 3h du matin appartient à la veille", () => {
  assert.equal(gameDayKey(paris("17", 3)), "2026-12-16");
  assert.equal(gameDayKey(paris("17", 7)), "2026-12-17");
  assert.ok(isSoiree(paris("16", 23)));
  assert.ok(!isSoiree(paris("16", 15)));
});

test("personKeyOf suit la règle du module économie", () => {
  assert.equal(personKeyOf({ subjectUserId: "u1", nickname: "Juju" }), "u:u1");
  assert.equal(personKeyOf({ nickname: "Zoé-Élise !" }), "n:zoeelise");
});

test("série de chasse : continue, casse, paliers", () => {
  let r = updateStreak({ count: 0, best: 0, lastDay: null }, "2026-12-14");
  assert.equal(r.streak.count, 1);
  r = updateStreak(r.streak, "2026-12-14");
  assert.equal(r.streak.count, 1);
  r = updateStreak(r.streak, "2026-12-15");
  r = updateStreak(r.streak, "2026-12-16");
  assert.equal(r.streak.count, 3);
  assert.deepEqual(r.milestone, { days: 3, coins: 30 });
  assert.ok(streakInDanger(r.streak, "2026-12-17"));
  assert.equal(liveStreak(r.streak, "2026-12-18"), 0);
  const broken = updateStreak(r.streak, "2026-12-19");
  assert.equal(broken.streak.count, 1);
  assert.equal(broken.broke, 3);
  assert.equal(broken.streak.best, 3);
});

test("rafale : personnes différentes en moins de 15 min", () => {
  const t0 = paris("16", 22);
  let r = updateRafale({ count: 0, lastAt: 0, keys: [] }, t0, "u:a");
  assert.equal(r.combo, 1);
  assert.equal(r.bonus, 0);
  r = updateRafale(r.rafale, t0 + 5 * 60_000, "u:b");
  assert.equal(r.combo, 2);
  assert.equal(r.bonus, 5);
  r = updateRafale(r.rafale, t0 + 8 * 60_000, "u:b"); // même personne : ni bonus ni casse
  assert.equal(r.combo, 2);
  assert.equal(r.bonus, 0);
  r = updateRafale(r.rafale, t0 + 12 * 60_000, "u:c");
  assert.equal(r.combo, 3);
  r = updateRafale(r.rafale, t0 + 60 * 60_000, "u:d");
  assert.equal(r.combo, 1);
});

test("Potédex : complétion sur les membres, paliers, dépassements", () => {
  const p = dexProgress(["u:a", "u:b", "n:inconnu"], ["a", "b", "c", "d"]);
  assert.deepEqual(p, { have: 2, total: 4, pct: 50, missing: ["c", "d"] });
  assert.deepEqual(milestonesToPay(50, [25], 4).map((m) => m.pct), [50]);
  assert.deepEqual(milestonesToPay(100, [], 2), [], "pas de paliers à deux");
  const o = overtaken({ me: 2, x: 2, y: 3, z: 0 }, "me", 3);
  assert.deepEqual(o.map((e) => e.uid), ["x"]);
});

test("avis de recherche : exclut les refus, cible les moins capturés, stable", () => {
  const now = paris("16", 20);
  const cand = [
    { uid: "a", lastCapturedAt: now - 1 * 86400_000, optOut: false, joinedAt: 0 },
    { uid: "b", lastCapturedAt: now - 9 * 86400_000, optOut: false, joinedAt: 0 },
    { uid: "c", lastCapturedAt: null, optOut: true, joinedAt: 0 },
    { uid: "d", lastCapturedAt: now - 5 * 86400_000, optOut: false, joinedAt: 0 },
  ];
  const t = pickWanted("g", "2026-12-16", cand, now);
  assert.deepEqual(t.map((x) => x.uid), ["b", "d"]);
  assert.ok(t[0].reward > t[1].reward);
  assert.deepEqual(pickWanted("g", "2026-12-16", cand, now), t);
  assert.deepEqual(pickWanted("g", "2026-12-16", cand.slice(0, 2), now), [], "trop peu de membres");
  assert.equal(wantedShare(0), 1);
  assert.equal(wantedShare(1), 0.5);
  assert.equal(wantedShare(2), 0);
});

test("drôlerie : score pondéré et paliers jamais repayés", () => {
  assert.equal(funnyScore({ a: "😂", b: "💀", c: "🔥", d: "??" }), 4);
  assert.deepEqual(funnyTiersToPay(9, 0).map((t) => t.index), [1, 2]);
  assert.deepEqual(funnyTiersToPay(9, 2), []);
  assert.deepEqual(funnyTiersToPay(2, 1), []);
});

test("récap de soirée : trophées, vetos respectés, soirée vide", () => {
  const card = (id: string, by: string, subj: string | null, nick: string, h: number, rarity = "commune", day = "16"): CardLite => ({
    id, creatorId: by, ownerId: by, subjectUserId: subj, nickname: nick, title: `Titre ${id}`, rarity, holo: false, createdAt: paris(day, h),
  });
  const cards = [
    card("1", "alice", "bob", "Bob", 22),
    card("2", "alice", "bob", "Bob", 23, "legendaire"),
    card("3", "carl", "bob", "Bob", 24),
    card("4", "alice", null, "Inconnu", 27), // 3h du matin le 17
    card("5", "alice", null, "Midi", 13), // pas en soirée
  ];
  const r = computeRecap({
    gid: "g", day: "2026-12-16", live: false, cards,
    names: { alice: "Alice", bob: "Bob", carl: "Carl" },
    funny: { "3": 5 }, log: [{ at: paris("16", 23), kind: "prime", uid: "carl", n: 80 }], vetoed: new Set(),
  });
  assert.equal(r.captures, 4);
  assert.equal(r.people, 2);
  const ids = r.awards.map((a) => a.id);
  assert.deepEqual(ids, ["tueur", "traque", "drole", "premier", "dernier", "chance", "primes"]);
  assert.equal(r.awards.find((a) => a.id === "traque")!.who, "Bob");
  assert.equal(r.awards.find((a) => a.id === "primes")!.who, "Carl");
  for (const a of r.awards) assert.ok(!/\{\w+\}/.test(a.line), `variable non remplie : ${a.line}`);

  const vetoed = computeRecap({ gid: "g", day: "2026-12-16", live: false, cards, names: {}, funny: { "3": 5 }, log: [], vetoed: new Set(["1", "2", "3"]) });
  assert.ok(!vetoed.awards.some((a) => a.id === "traque" || a.id === "drole"));

  const empty = computeRecap({ gid: "g", day: "2026-12-10", live: false, cards, names: {}, funny: {}, log: [], vetoed: new Set() });
  assert.equal(empty.captures, 0);
  assert.ok(empty.empty);
});

test("textes : aucune variable oubliée avec les variables prévues", () => {
  const vars = { a: "A", b: "B", c: 1, n: 2, t: "T", m: "M", x: 3, y: 2, l: "L", h: "3h", r: "Rare" };
  const walk = (v: unknown): string[] => (typeof v === "string" ? [v] : Array.isArray(v) ? v.flatMap(walk) : v && typeof v === "object" ? Object.values(v).flatMap(walk) : []);
  for (const s of walk(COPY)) assert.ok(!/\{\w+\}/.test(fill(s, vars)), s);
});

test("inconnu·es : ne comptent qu'avec accord ou sans photo gardée, dex par archétype", async () => {
  const { strangerCounts, streetSlot } = await import("../engine");
  assert.equal(strangerCounts({ subjectKind: "inconnu", photo: "blob/x.jpg" }), false);
  assert.equal(strangerCounts({ subjectKind: "inconnu", photo: "blob/x.jpg", strangerConsent: true }), true);
  assert.equal(strangerCounts({ subjectKind: "inconnu", photo: null }), true);
  assert.equal(strangerCounts({ subjectKind: "pote", photo: null }), false);
  assert.equal(streetSlot({ type: "Chaos", rarity: "rare" }), "Chaos:rare");
});
