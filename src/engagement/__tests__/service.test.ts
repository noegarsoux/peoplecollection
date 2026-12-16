import { test } from "node:test";
import assert from "node:assert/strict";
import { installFakeUpstash } from "./fake-upstash";

installFakeUpstash();
const { redis, K } = await import("@/lib/db");
const { engagement } = await import("../index");
const { gameDayKey } = await import("../time");

const G = "g1";
const people = ["alice", "bob", "carl", "dina"];
const db = redis();
const now = Date.now();

async function seed() {
  await db.set(K.group(G), { id: G, name: "Les Potes", code: "ABC", ownerId: "alice", createdAt: 0 });
  for (const id of people) {
    await db.set(K.user(id), { id, username: id[0].toUpperCase() + id.slice(1) });
    await db.hset(K.members(G), { [id]: { userId: id, coins: 500, joinedAt: now - 10 * 86400_000, team: [] } });
  }
}
let n = 0;
async function capture(by: string, subject: string | null, nickname: string, at = Date.now()) {
  const card = { id: `c${++n}`, groupId: G, creatorId: by, ownerId: by, subjectUserId: subject, nickname, title: `Titre ${n}`, rarity: "rare", holo: false, createdAt: at };
  await db.set(K.card(card.id), card);
  await db.zadd(K.cards(G), { score: card.createdAt, member: card.id });
  const out = await engagement().onCapture(G, by, by, card);
  return { card, out };
}
const coins = async (id: string) => ((await db.hget(K.members(G), id)) as { coins: number }).coins;

test("parcours complet : capture, Potédex, contrat, votes, récap, préférences", async () => {
  await seed();

  // Avis de recherche du jour posé paresseusement au premier état
  const st0 = await engagement().state(G, "alice");
  assert.equal(st0.wanted.targets.length, 2);
  assert.equal(st0.potedex.total, 4);

  // Carl met un contrat sur Bob
  const carlBefore = await coins("carl");
  await engagement().postBounty(G, "carl", "Carl", { targetId: "bob", amount: 50, motive: "Sait des choses" });
  assert.equal(await coins("carl"), carlBefore - 50);
  await assert.rejects(engagement().postBounty(G, "carl", "Carl", { targetId: "carl", amount: 50, motive: "Sait des choses" }));
  await assert.rejects(engagement().postBounty(G, "carl", "Carl", { targetId: "bob", amount: 50, motive: "texte libre" }));

  // Alice capture Bob : découverte + contrat rempli (+ peut-être avis du jour)
  const aliceBefore = await coins("alice");
  const { card, out } = await capture("alice", "bob", "Bob");
  assert.ok(out.coins >= 15 + 50, `gain ${out.coins}`);
  assert.equal(await coins("alice"), aliceBefore + out.coins);
  const bobInbox = await engagement().state(G, "bob");
  assert.ok(bobInbox.inbox.some((x) => x.kind === "capture-toi"));
  assert.ok(bobInbox.inbox.some((x) => x.kind === "prime-sur-toi"));
  assert.equal(bobInbox.bounties.find((b) => b.targetId === "bob")?.status, "claimed");

  // Rafale + paliers de Potédex (50 % puis 75 %)
  const r2 = await capture("alice", "carl", "Carl", Date.now() + 1000);
  assert.ok(r2.out.notifications.some((t) => t.includes("Rafale")), r2.out.notifications.join(" | "));
  const r3 = await capture("alice", "alice", "Alice", Date.now() + 2000);
  assert.ok(r3.out.notifications.some((t) => t.includes("75 %")), r3.out.notifications.join(" | "));
  assert.ok(r3.out.notifications.some((t) => t.includes("Dina")), "il ne manque plus que Dina");

  // Dépassement : Dina capture deux personnes, puis Carl la dépasse
  await capture("dina", "bob", "Bob");
  await capture("carl", "bob", "Bob");
  await capture("carl", "dina", "Dina");
  await capture("carl", "alice", "Alice");
  const dina = await engagement().state(G, "dina");
  assert.ok(dina.inbox.some((x) => x.kind === "depasse"), "Dina a été dépassée");

  // Votes : pas pour sa propre photo, paliers payés une fois
  await assert.rejects(engagement().vote(G, "alice", "Alice", card.id, "😂"));
  const creatorBefore = await coins("alice");
  await engagement().vote(G, "carl", "Carl", card.id, "💀");
  const v = await engagement().vote(G, "dina", "Dina", card.id, "😂");
  assert.equal(v.score, 3);
  assert.equal(await coins("alice"), creatorBefore + 10);
  await engagement().vote(G, "dina", "Dina", card.id, null);
  await engagement().vote(G, "dina", "Dina", card.id, "😂");
  assert.equal(await coins("alice"), creatorBefore + 10, "palier jamais repayé");

  // Veto par Bob (la personne photographiée)
  await assert.rejects(engagement().veto(G, "dina", card.id, true));
  const vetoed = await engagement().veto(G, "bob", card.id, true);
  assert.ok(vetoed.vetoed);
  await assert.rejects(engagement().vote(G, "carl", "Carl", card.id, "🔥"));
  const st = await engagement().state(G, "alice");
  assert.ok(!st.funny.some((f) => f.cardId === card.id));

  // Récap (journée courante) et pastille
  const recap = await engagement().recap(G, gameDayKey(Date.now()));
  assert.equal(recap.group, "Les Potes");
  const badge = await engagement().badge(G, "alice");
  assert.equal(badge.streak, 1);

  // Refus des avis : contrats annulés et remboursés, plus d'avis possibles
  await engagement().postBounty(G, "alice", "Alice", { targetId: "dina", amount: 40, motive: "Témoin gênant" });
  const aliceMid = await coins("alice");
  await engagement().setPrefs(G, "dina", { wantedOptOut: true });
  assert.equal(await coins("alice"), aliceMid + 40);
  await assert.rejects(engagement().postBounty(G, "alice", "Alice", { targetId: "dina", amount: 40, motive: "Témoin gênant" }));

  // Suppression de carte : votes nettoyés
  await engagement().onCardDeleted(G, card.id);
  assert.equal((await engagement().votes(G, "carl", card.id)).score, 0);

  // Inconnu·es : rien sans accord si la photo est gardée ; dex de la rue sinon
  const base = { groupId: G, creatorId: "carl", ownerId: "carl", subjectUserId: null, nickname: "", title: "Joggeur de l'aube", rarity: "epique", holo: false, createdAt: Date.now(), subjectKind: "inconnu", type: "Chaos" };
  const kept = await engagement().onCapture(G, "carl", "Carl", { ...base, id: "s1", photo: "blob/s1.jpg" });
  assert.equal(kept.coins, 0);
  const anon = await engagement().onCapture(G, "carl", "Carl", { ...base, id: "s2", photo: null });
  assert.ok(anon.coins >= 20, anon.notifications.join(" | "));
  const yes = await engagement().onCapture(G, "carl", "Carl", { ...base, id: "s3", photo: "blob/s3.jpg", strangerConsent: true, rarity: "rare" });
  assert.ok(yes.notifications.some((t) => t.includes("culot")), yes.notifications.join(" | "));
  const carlState = await engagement().state(G, "carl");
  assert.equal(carlState.street.have, 2);
  await assert.rejects(engagement().postBounty(G, "alice", "Alice", { targetId: "s1", amount: 40, motive: "Témoin gênant" }));

  // Cron
  const cron = await engagement().cron("evening");
  assert.equal(cron.groups, 1);
});
