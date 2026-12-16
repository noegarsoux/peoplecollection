/**
 * Tests du module social sur un Redis en mémoire.
 * Lancer : npm run test:social
 */
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { K } from "@/lib/db";
import { rarityOf } from "@/lib/game";
import { allMembers, newMember } from "../base";
import type { SocialCtx } from "../ctx";
import { SocialError } from "../errors";
import { addComment, feed, toggleReaction } from "../feed";
import { leaderboard } from "../leaderboards";
import { counterTrade, createListing, expireTrades, listListings, offerOnListing } from "../market";
import { addFlashChallenge, createParty, endParty, joinParty, judgeFlash, partyState, submitFlash } from "../parties";
import {
  afterCapture,
  answerConsent,
  assertCaptureAllowed,
  claimCard,
  claimDelete,
  createClaimLink,
  myAppearances,
  setPrivacy,
  viewClaim,
  visibleCards,
} from "../privacy";
import { MemoryKV } from "../store/memory";
import type { BaseTrade, Card, Viewer } from "../types";

const T0 = Date.UTC(2026, 11, 20, 21, 0);
let clock = T0;
let ctx: SocialCtx;
let kv: MemoryKV;
let deleted: string[];
const GID = "g1";
const alice: Viewer = { id: "ua", username: "Alice" };
const bob: Viewer = { id: "ub", username: "Bob" };
const chloe: Viewer = { id: "uc", username: "Chloé" };
const dan: Viewer = { id: "ud", username: "Dan" }; // pas dans le groupe
let n = 0;

async function addUser(v: Viewer, inGroup = true) {
  await kv.set(K.user(v.id), { id: v.id, username: v.username, createdAt: T0 });
  if (inGroup) {
    await kv.hset(K.members(GID), v.id, newMember(v.id, T0));
    await kv.sadd(K.userGroups(v.id), GID);
  }
}

async function card(owner: Viewer, over: Partial<Card> = {}): Promise<Card> {
  const c: Card = {
    id: `c${++n}`,
    groupId: GID,
    ownerId: owner.id,
    creatorId: owner.id,
    subjectUserId: null,
    nickname: `Pote ${n}`,
    title: "Le Titre",
    type: "Chill",
    rarity: "commune",
    holo: false,
    stats: { pv: 50, atk: 50, def: 50, vit: 50 },
    abilities: [],
    flavor: "",
    traits: [],
    serial: n,
    xp: 0,
    wins: 0,
    losses: 0,
    photo: `photos/${GID}/c${n}.jpg`,
    reported: false,
    aiSource: "secours",
    createdAt: clock,
    ...over,
  };
  await kv.set(K.card(c.id), c);
  await kv.zadd(K.cards(GID), c.createdAt, c.id);
  return c;
}

const rejects = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => e instanceof SocialError && e.code === code);

beforeEach(async () => {
  clock = T0;
  n = 0;
  deleted = [];
  kv = new MemoryKV(() => clock);
  ctx = { kv, now: () => clock, deletePhoto: async (p) => void deleted.push(p) };
  await kv.set(K.group(GID), { id: GID, name: "Les Potes", code: "ABCDEF", ownerId: alice.id, createdAt: T0 });
  await kv.set(K.groupCode("ABCDEF"), GID);
  for (const v of [alice, bob, chloe]) await addUser(v);
  await addUser(dan, false);
});

describe("fil", () => {
  it("réactions en bascule et commentaires", async () => {
    await kv.lpush(K.feed(GID), { id: "e1", at: T0, kind: "capture", text: "x" });
    assert.equal((await toggleReaction(ctx, bob, GID, "e1", "🔥")).count, 1);
    await toggleReaction(ctx, alice, GID, "e1", "🔥");
    assert.equal((await toggleReaction(ctx, bob, GID, "e1", "🔥")).count, 1);
    await rejects(toggleReaction(ctx, bob, GID, "e1", "🍕"), "invalid");
    await rejects(toggleReaction(ctx, bob, GID, "nope", "🔥"), "not_found");
    await addComment(ctx, bob, GID, "e1", "  trop  fort ");
    await rejects(addComment(ctx, bob, GID, "e1", "encore"), "rate_limited");
    const [item] = await feed(ctx, GID, alice.id);
    assert.deepEqual(item.reactions, [{ emoji: "🔥", count: 1, mine: true }]);
    assert.equal(item.comments[0].text, "trop fort");
  });
});

describe("classements", () => {
  it("collection, star (avec opt-out) et semaine", async () => {
    await card(alice, { rarity: "legendaire" });
    await card(bob, { rarity: "rare", subjectUserId: chloe.id });
    await card(bob, { subjectUserId: chloe.id, createdAt: T0 - 30 * 86400000 });
    const col = await leaderboard(ctx, GID, bob.id, "collection");
    assert.equal(col.entries[0].userId, alice.id);
    assert.equal(col.entries[0].score, 50);
    assert.equal(col.me?.rank, 2);
    const star = await leaderboard(ctx, GID, bob.id, "star", "all");
    assert.equal(star.entries[0].score, 2);
    assert.equal((await leaderboard(ctx, GID, bob.id, "star", "week")).entries[0].score, 1);
    await setPrivacy(ctx, chloe.id, { showInStarBoard: false });
    assert.ok(!(await leaderboard(ctx, GID, bob.id, "star")).entries.some((e) => e.userId === chloe.id));
  });
});

describe("marché", () => {
  it("annonce, offre conditionnée, contre-offre, expiration", async () => {
    const target = await card(alice, { rarity: "epique" });
    const meh = await card(bob);
    const good = await card(bob, { rarity: "rare" });
    const l = await createListing(ctx, alice, { groupId: GID, cardId: target.id, wish: "une Rare", minRarity: "rare" });
    await rejects(createListing(ctx, alice, { groupId: GID, cardId: target.id }), "conflict");
    await rejects(createListing(ctx, bob, { groupId: GID, cardId: target.id }), "forbidden");
    await rejects(offerOnListing(ctx, bob, { groupId: GID, listingId: l.id, give: [meh.id] }), "invalid");
    const offer = await offerOnListing(ctx, bob, { groupId: GID, listingId: l.id, give: [good.id] });
    assert.deepEqual([offer.from, offer.to, offer.take, offer.listingId], [bob.id, alice.id, [target.id], l.id]);
    await rejects(offerOnListing(ctx, bob, { groupId: GID, listingId: l.id, give: [good.id] }), "conflict");

    const counter = await counterTrade(ctx, alice, { groupId: GID, tradeId: offer.id, give: [target.id], take: [good.id, meh.id] });
    assert.equal(counter.counterOf, offer.id);
    assert.equal((await kv.hget<BaseTrade>(K.trades(GID), offer.id))!.status, "declined");
    await rejects(counterTrade(ctx, bob, { groupId: GID, tradeId: offer.id, give: [good.id] }), "not_found");

    // l'annonce se ferme toute seule quand la carte change de main
    await kv.set(K.card(target.id), { ...target, ownerId: bob.id });
    assert.equal((await listListings(ctx, GID)).length, 0);

    clock += 4 * 86400000;
    assert.equal(await expireTrades(ctx, GID), 1);
  });
});

describe("vie privée", () => {
  it("blocage et carte en attente d'accord", async () => {
    await setPrivacy(ctx, chloe.id, { blockCapture: true });
    await rejects(assertCaptureAllowed(ctx, chloe.id, bob.id), "forbidden");
    await assertCaptureAllowed(ctx, chloe.id, chloe.id); // selfie autorisé
    await setPrivacy(ctx, chloe.id, { blockCapture: false, consentMode: "ask" });
    const c = await card(bob, { subjectUserId: chloe.id });
    assert.deepEqual(await afterCapture(ctx, c), { pending: true });
    assert.equal((await visibleCards(ctx, GID, alice.id, [c])).length, 0);
    assert.equal((await visibleCards(ctx, GID, chloe.id, [c]))[0].pendingConsent, true);
    await rejects(answerConsent(ctx, bob, GID, c.id, true), "forbidden");
    const apps = await myAppearances(ctx, chloe);
    assert.equal(apps[0].pending, true);
    await answerConsent(ctx, chloe, GID, c.id, true);
    assert.equal((await visibleCards(ctx, GID, alice.id, [c])).length, 1);
    const c2 = await card(bob, { subjectUserId: chloe.id });
    await afterCapture(ctx, c2);
    await answerConsent(ctx, chloe, GID, c2.id, false);
    assert.equal(await kv.get(K.card(c2.id)), null);
    assert.deepEqual(deleted, [c2.photo]);
  });

  it("lien de revendication : suppression sans compte et revendication", async () => {
    const c = await card(bob, { nickname: "Dan" });
    await kv.lpush(K.feed(GID), { id: "e9", at: T0, kind: "capture", text: "Bob a capturé Dan", cardId: c.id });
    await rejects(createClaimLink(ctx, chloe, GID, c.id), "forbidden");
    const { token } = await createClaimLink(ctx, bob, GID, c.id);
    assert.equal((await createClaimLink(ctx, bob, GID, c.id)).token, token);
    const view = await viewClaim(ctx, token);
    assert.equal(view.capturedBy, "Bob");
    assert.equal(view.card.nickname, "Dan");
    await claimDelete(ctx, token);
    assert.equal(await kv.get(K.card(c.id)), null);
    assert.ok(!(await feed(ctx, GID, bob.id)).some((e) => e.cardId === c.id), "l'événement lié disparaît du fil");
    await rejects(viewClaim(ctx, token), "not_found");

    const c2 = await card(bob, { nickname: "Dan" });
    const t2 = (await createClaimLink(ctx, bob, GID, c2.id)).token;
    const res = await claimCard(ctx, dan, t2);
    assert.equal(res.joined, true);
    assert.equal((await kv.get<Card>(K.card(c2.id)))!.subjectUserId, dan.id);
    assert.ok((await allMembers(ctx, GID)).some((m) => m.userId === dan.id));
    await rejects(createClaimLink(ctx, bob, GID, c2.id), "conflict");
  });
});

describe("mode soirée", () => {
  it("rejoindre, éditions limitées, défis, flash, trophées", async () => {
    const party = await createParty(ctx, alice, { groupId: GID, name: "Crémaillère", editionSize: 5, durationHours: 4 });
    assert.equal(party.challenges.length, 5);
    assert.equal(party.challenges[0].title, "Échauffement");
    await rejects(createParty(ctx, bob, { groupId: GID, name: "Doublon" }), "conflict");

    // Bob a utilisé sa pellicule : elle est rechargée à l'arrivée
    const m = (await kv.hget<any>(K.members(GID), bob.id))!;
    await kv.hset(K.members(GID), bob.id, { ...m, films: 0, filmsAt: clock });
    assert.equal((await joinParty(ctx, bob, { partyId: party.id })).refilled, true);
    assert.equal((await kv.hget<any>(K.members(GID), bob.id)).films, 5);
    // Dan n'est pas dans le groupe : il rejoint grâce au code
    await rejects(joinParty(ctx, dan, { partyId: party.id }), "forbidden");
    assert.equal((await joinParty(ctx, dan, { code: party.code })).joinedGroup, true);

    const cards: Card[] = [];
    for (let i = 0; i < 4; i++) {
      clock += 60_000;
      cards.push(await card(bob, { subjectUserId: i % 2 ? dan.id : null, rarity: i === 3 ? "legendaire" : "commune" }));
    }
    clock += 60_000;
    await card(chloe); // Chloé n'a pas rejoint la soirée : ne compte pas
    clock += 60_000;
    await card(dan, { holo: true });
    clock += 60_000;
    cards.push(await card(alice));

    let s = await partyState(ctx, bob, party.id);
    assert.equal(s.party.status, "live");
    assert.equal(s.minted, 5);
    const eds = s.drops.map((d) => d.edition.number).sort();
    assert.deepEqual(eds, [1, 2, 3, 4, 5]);
    assert.ok(s.drops.find((d) => d.edition.number === 1)!.edition.gold);
    const warmup = s.challenges.find((c) => c.title === "Échauffement")!;
    assert.equal(warmup.done, true);
    assert.equal(warmup.winners[0].username, "Bob");
    assert.ok(s.scoreboard.find((e) => e.userId === bob.id)!.score >= 4 * 2 + 10, "captures + échauffement");
    assert.ok(s.moments.some((x) => x.text.includes(rarityOf("legendaire").label)));

    // défi flash
    const fl = await addFlashChallenge(ctx, alice, party.id, { title: "Quelqu'un avec un chapeau", points: 40, durationMin: 10 });
    await rejects(addFlashChallenge(ctx, bob, party.id, { title: "Moi aussi" }), "forbidden");
    clock += 60_000;
    const proof = await card(dan);
    await submitFlash(ctx, dan, party.id, fl.id, proof.id);
    await rejects(submitFlash(ctx, bob, party.id, fl.id, cards[0].id), "invalid");
    s = await partyState(ctx, bob, party.id);
    assert.ok(!s.party.challenges.find((c) => c.id === fl.id)!.submissions!.length, "Bob ne voit pas les preuves des autres");
    await judgeFlash(ctx, alice, party.id, fl.id, dan.id, true);
    s = await partyState(ctx, dan, party.id);
    assert.equal(s.challenges.find((c) => c.id === fl.id)!.winners[0].userId, dan.id);

    // fin : trophées et points au classement du groupe
    const ended = await endParty(ctx, alice, party.id);
    assert.ok(ended.awards!.some((a) => a.key === "paparazzi" && a.userId === bob.id));
    assert.ok(ended.awards!.some((a) => a.key === "star" && a.userId === dan.id));
    const lb = await leaderboard(ctx, GID, bob.id, "party");
    assert.ok(lb.entries[0].score > 0);
    await rejects(endParty(ctx, alice, party.id), "conflict");
    // une capture après la fin ne compte plus
    clock += 60_000;
    await card(bob);
    assert.equal((await partyState(ctx, bob, party.id)).me!.progress.captures, 4);
  });

  it("se termine toute seule à l'heure prévue", async () => {
    const p = await createParty(ctx, alice, { groupId: GID, name: "Apéro", durationHours: 1 });
    clock += 30 * 60_000;
    await card(alice, { rarity: "rare" });
    clock += 2 * 3600_000;
    const s = await partyState(ctx, alice, p.id);
    assert.equal(s.party.status, "ended");
    assert.ok(s.party.awards && s.party.awards.length > 0);
    const f = await feed(ctx, GID, alice.id);
    assert.ok(f.some((e) => e.text.startsWith("🌙 Fin de « Apéro »")));
  });
});

describe("collections", () => {
  it("annuaire, profil, vitrine et galerie des raretés", async () => {
    const { collections, profile, rarest, setShowcase } = await import("../profiles");
    const myth = await card(bob, { rarity: "mythique", subjectUserId: alice.id });
    const holo = await card(bob, { rarity: "rare", holo: true });
    await card(bob);
    await card(alice, { rarity: "epique" });
    await setPrivacy(ctx, chloe.id, { consentMode: "ask" });
    const hidden = await card(alice, { rarity: "legendaire", subjectUserId: chloe.id });
    await afterCapture(ctx, hidden);

    const list = await collections(ctx, chloe, GID);
    assert.equal(list[0].userId, bob.id);
    assert.equal(list[0].cardCount, 3);
    assert.equal(list[0].jewel!.id, myth.id);
    assert.equal(list.find((r) => r.userId === alice.id)!.cardCount, 2, "Chloé voit la carte en attente qui la concerne");
    assert.equal((await collections(ctx, bob, GID)).find((r) => r.userId === alice.id)!.cardCount, 1, "Bob ne la voit pas");

    await setShowcase(ctx, bob, GID, [holo.id, myth.id]);
    await rejects(setShowcase(ctx, alice, GID, [holo.id]), "forbidden");
    const p = await profile(ctx, alice, GID, bob.id);
    assert.deepEqual(p.showcase.map((c) => c.id), [holo.id, myth.id]);
    assert.equal(p.cards[0].id, myth.id);
    assert.equal(p.stats.cardCount, 3);
    assert.equal(p.rank, 1);
    assert.equal(p.cards[0].photo, `/api/photo/${myth.id}?g=${GID}`);
    await rejects(profile(ctx, alice, GID, dan.id), "not_found");

    const g = await rarest(ctx, bob, GID, { minRarity: "rare" });
    assert.deepEqual(g.cards.map((c) => c.id), [myth.id, (await collections(ctx, bob, GID)).find((r) => r.userId === alice.id)!.jewel!.id, holo.id]);
    assert.equal(g.cards[0].ownerName, "Bob");

    const size = await leaderboard(ctx, GID, bob.id, "size");
    assert.equal(size.entries[0].score, 3);
    const rare = await leaderboard(ctx, GID, bob.id, "rare");
    assert.equal(rare.entries.find((e) => e.userId === bob.id)!.detail, `meilleure : ${rarityOf("mythique").label}`);
    assert.equal(rare.entries.find((e) => e.userId === alice.id)!.score, 1, "la carte en attente ne compte pas");
  });
});
