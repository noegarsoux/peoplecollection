import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COLLECTIONS } from "../config";
import { findSamePerson } from "../dedupe";
import { buildCollections, buildGoals, gameDay, goalPeriod, goalsFor, resolvePersons, type CardLike } from "../engine";
import { cardTags, inferTags, isSafeFree, normalizeTag, normalizeTags } from "../normalize";
import { CollectionsService } from "../service";
import { MemoryCollectionsStore } from "../store";
import { TAGS, describeTag } from "../taxonomy";

const T0 = Date.UTC(2026, 11, 16, 20, 0); // mercredi 16/12/2026, 21h à Paris
let n = 0;
function card(p: Partial<CardLike> & { creatorId: string; nickname: string }): CardLike {
  n++;
  return { id: `c${n}`, ownerId: p.creatorId, type: "Chill", createdAt: T0 + n * 60_000, tags: [], traits: [], ...p };
}

describe("normalisation des tags", () => {
  it("ramène synonymes, accents, pluriels et articles au vocabulaire", () => {
    assert.equal(normalizeTag({ facet: "metier", value: "Barmaid" }), "metier:barman");
    assert.equal(normalizeTag({ facet: "lieu", value: "le Canapé" }), "lieu:canape");
    assert.equal(normalizeTag({ facet: "objet", value: "des bières" }), "objet:biere");
    assert.equal(normalizeTag({ facet: "objet", value: "biere" }), "objet:biere");
    assert.equal(normalizeTag({ facet: "objet", value: "pinte de bière à la main" }), "objet:biere");
    assert.equal(normalizeTag({ facet: "action", value: "karaoké" }), "action:chante");
  });
  it("garde un tag libre propre, refuse les tags sur le corps ou l'identité", () => {
    assert.equal(normalizeTag({ facet: "tenue", value: "Poncho" }), "tenue:poncho");
    assert.equal(normalizeTag({ facet: "tenue", value: "barbe" }), null);
    assert.equal(normalizeTag({ facet: "tenue", value: "cheveux bleus" }), null);
    assert.equal(normalizeTag({ facet: "action", value: "dort" }), null);
    assert.equal(normalizeTag({ facet: "inconnue", value: "danse" }), null);
    assert.equal(normalizeTag({ facet: "lieu", value: "Rue de Rivoli" }), null, "pas de lieu libre");
    assert.equal(normalizeTag({ facet: "metier", value: "avocat" }), null, "pas de métier deviné");
    assert.equal(normalizeTag({ facet: "lieu", value: "marché" }), "lieu:marche");
    assert.equal(isSafeFree("gros nez"), false);
    assert.equal(isSafeFree("trottinette"), true);
  });
  it("dédoublonne et accepte la forme texte « facette:valeur »", () => {
    assert.deepEqual(normalizeTags(["lieu:sofa", { facet: "lieu", value: "canapé" }, "action:danser"]), ["lieu:canape", "action:danse"]);
  });
  it("devine les tags des anciennes cartes dans leurs traits, et les combinaisons", () => {
    assert.deepEqual(inferTags(["Bière à la main", "chemise hawaïenne"]).sort(), ["objet:biere", "tenue:chemiseafleurs"]);
    assert.ok(cardTags({ tags: ["lieu:canape"], traits: ["canette de bière"] }).includes("combo:canapebiere"));
  });
  it("chaque tag du vocabulaire a un nom, un sous-titre et une facette valide", () => {
    for (const t of TAGS) {
      assert.ok(t.name && t.blurb && describeTag(t.id), t.id);
      assert.equal(normalizeTag({ facet: t.facet, value: t.label }), t.id, t.id);
    }
  });
});

describe("personnes distinctes (anti-doublon)", () => {
  it("le même membre tagué ou le même surnom ne compte qu'une fois", () => {
    const cards = [
      card({ creatorId: "a", nickname: "Max", subjectUserId: "m1" }),
      card({ creatorId: "a", nickname: "Maxou", subjectUserId: "m1" }),
      card({ creatorId: "b", nickname: "max" }),
      card({ creatorId: "b", nickname: "Léa" }),
    ];
    const p = resolvePersons(cards);
    assert.equal(new Set([...p.values()].map((x) => x.key)).size, 2);
  });
  it("deux membres différents ne sont jamais fusionnés, même avec le même surnom", () => {
    const cards = [card({ creatorId: "a", nickname: "Max", subjectUserId: "m1" }), card({ creatorId: "a", nickname: "Max", subjectUserId: "m2" })];
    assert.equal(new Set([...resolvePersons(cards).values()].map((x) => x.key)).size, 2);
  });
  it("même joueur, même tenue décrite, quelques minutes plus tard : rattachée à la même personne", () => {
    const a = card({ creatorId: "a", nickname: "Le mec au poncho", look: "poncho rayé rouge, bob jaune, lunettes de soleil" });
    const b = card({ creatorId: "a", nickname: "Señor Poncho", look: "bob jaune, poncho rayé rouge et lunettes de soleil" });
    const c = card({ creatorId: "a", nickname: "Costard", look: "costume gris, cravate verte, montre dorée" });
    assert.equal(findSamePerson(b, [a, c])?.id, a.id);
    assert.equal(findSamePerson(c, [a, b]), null);
    const other = { ...b, creatorId: "z" };
    assert.equal(findSamePerson(other, [a]), null, "un autre joueur n'est pas concerné");
    const later = { ...b, createdAt: a.createdAt + 7 * 3_600_000 };
    assert.equal(findSamePerson(later, [a]), null, "hors fenêtre");
    const p = resolvePersons([a, { ...b, samePersonAs: a.id }, c]);
    assert.equal(p.get(a.id)!.key, p.get(b.id)!.key);
  });
});

describe("collections partagées", () => {
  const tag = ["metier:barman"];
  it("naît à 3 personnes distinctes de 2 joueurs, pas avant", () => {
    const base = [card({ creatorId: "a", nickname: "Jo", tags: tag }), card({ creatorId: "a", nickname: "Sam", tags: tag })];
    let cols = buildCollections(base, ["a", "b"]);
    assert.equal(cols.find((c) => c.id === "metier:barman")?.state, "en_vue");
    // 3e personne mais même joueur : toujours en vue
    cols = buildCollections([...base, card({ creatorId: "a", nickname: "Tom", tags: tag })], ["a", "b"]);
    assert.equal(cols.find((c) => c.id === "metier:barman")?.state, "en_vue");
    cols = buildCollections([...base, card({ creatorId: "b", nickname: "Tom", tags: tag })], ["a", "b"]);
    const col = cols.find((c) => c.id === "metier:barman")!;
    assert.equal(col.state, "ouverte");
    assert.equal(col.name, "Les Barmen");
    assert.equal(col.tierLabel, "Ouverte");
  });
  it("trois photos de la même personne ne font pas une collection", () => {
    const cards = [
      card({ creatorId: "a", nickname: "Jo", subjectUserId: "m1", tags: tag }),
      card({ creatorId: "b", nickname: "Joseph", subjectUserId: "m1", tags: tag }),
      card({ creatorId: "b", nickname: "jo", tags: tag }),
    ];
    assert.equal(buildCollections(cards, ["a", "b", "m1"]).length, 0);
  });
  it("plafonne les personnes sans compte apportées par un même joueur dans la journée", () => {
    const cfg = COLLECTIONS.maxUnlinkedPerCapturerPerDay;
    const cards = Array.from({ length: cfg + 2 }, (_, i) => card({ creatorId: "a", nickname: `Inconnu ${i}`, tags: tag }));
    cards.push(card({ creatorId: "b", nickname: "Zoé", tags: tag }));
    const col = buildCollections(cards, ["a", "b"]).find((c) => c.id === "metier:barman")!;
    assert.equal(col.persons, cfg + 1);
    // le lendemain, la chasse reprend
    const tomorrow = card({ creatorId: "a", nickname: "Inconnu demain", tags: tag, createdAt: T0 + 86_400_000 });
    assert.equal(buildCollections([...cards, tomorrow], ["a", "b"]).find((c) => c.id === "metier:barman")!.persons, cfg + 2);
  });
  it("complète quand tout le groupe y est", () => {
    const members = ["a", "b", "c", "d"];
    const cards = members.map((m, i) => card({ creatorId: members[(i + 1) % 4], nickname: m, subjectUserId: m, tags: ["lieu:canape"] }));
    const col = buildCollections(cards, members).find((c) => c.id === "lieu:canape")!;
    assert.equal(col.complete, true);
    assert.deepEqual(col.missingMembers, []);
  });
});

describe("objectifs de groupe", () => {
  it("semaine de jeu du lundi 6h au lundi 6h, heure de Paris", () => {
    const p = goalPeriod(T0);
    assert.equal(p.key, "2026-12-14");
    assert.equal(new Date(p.start).toISOString(), "2026-12-14T05:00:00.000Z");
    assert.equal(p.end - p.start, 7 * 86_400_000);
    // dimanche 3h du matin à Paris : encore la semaine d'avant le lundi 6h
    assert.equal(goalPeriod(Date.UTC(2026, 11, 21, 4, 0)).key, "2026-12-14");
    assert.equal(goalPeriod(Date.UTC(2026, 11, 21, 6, 0)).key, "2026-12-21");
    assert.equal(gameDay(Date.UTC(2026, 11, 17, 3, 0)), "2026-12-16");
  });
  it("trois objectifs déterministes : une action, un type de carte, un trait", () => {
    const a = goalsFor("g1", "2026-12-14", 6);
    assert.deepEqual(a, goalsFor("g1", "2026-12-14", 6));
    assert.equal(a.length, 3);
    assert.ok(a[0].key.startsWith("action:"));
    assert.equal(a[1].kind, "type");
    assert.equal(a[0].target, 6);
  });
  it("compte les personnes distinctes capturées pendant la semaine", () => {
    const [goal] = goalsFor("g1", goalPeriod(T0).key, 4);
    const cards = [
      card({ creatorId: "a", nickname: "P1", tags: [goal.key] }),
      card({ creatorId: "a", nickname: "P1", tags: [goal.key] }), // doublon
      card({ creatorId: "b", nickname: "P2", tags: [goal.key] }),
      card({ creatorId: "b", nickname: "P3", tags: [goal.key], createdAt: T0 - 30 * 86_400_000 }), // trop vieille
    ];
    const g = buildGoals("g1", cards, ["a", "b", "c", "d"], T0 + 3_600_000)[0];
    assert.equal(g.progress, 2);
    assert.equal(g.done, false);
  });
});

describe("service : récompenses une seule fois", () => {
  it("paie l'ouverture et les paliers aux contributeurs, une seule fois", async () => {
    const store = new MemoryCollectionsStore();
    const svc = new CollectionsService(store, () => T0 + 3_600_000);
    const tag = ["objet:biere"];
    store.members.set("g", ["a", "b", "c"]);
    store.cards.set("g", [
      card({ creatorId: "a", nickname: "P1", tags: tag }),
      card({ creatorId: "a", nickname: "P2", tags: tag }),
      card({ creatorId: "b", nickname: "P3", tags: tag }),
    ]);
    const trigger = store.cards.get("g")![2];
    const r1 = await svc.sync("g", trigger);
    assert.ok(r1.notes.some((x) => x.kind === "naissance"));
    const open = COLLECTIONS.tiers[0].coins;
    assert.equal(store.coins.get("g:a"), open);
    assert.equal(store.coins.get("g:b"), open + Math.round(open * COLLECTIONS.finisherBonus));
    assert.equal(store.coins.get("g:c"), undefined);
    assert.equal(store.feedLog.length, 1);
    await svc.sync("g");
    assert.equal(store.coins.get("g:a"), open, "pas de double paiement");
    assert.equal(store.feedLog.length, 1);
  });
  it("signale le doublon à la capture", async () => {
    const store = new MemoryCollectionsStore();
    const svc = new CollectionsService(store, () => T0 + 3_600_000);
    store.members.set("g", ["a", "b"]);
    const first = card({ creatorId: "a", nickname: "Kiki", tags: ["tenue:pyjama"], look: "pyjama licorne rose, chaussons géants, bonnet" });
    store.cards.set("g", [first]);
    const dup = await svc.prepareCard("g", card({ creatorId: "a", nickname: "Kiki 2", tags: ["tenue:pyjama"], look: "pyjama licorne rose, bonnet, chaussons géants" }));
    assert.equal(dup.samePersonAs, first.id);
    store.cards.set("g", [first, dup, card({ creatorId: "b", nickname: "Lou", tags: ["tenue:pyjama"] })]);
    const r = await svc.sync("g", dup);
    assert.ok(r.notes.some((x) => x.kind === "doublon"));
  });
  it("paie tout le groupe quand un objectif est atteint", async () => {
    const store = new MemoryCollectionsStore();
    const svc = new CollectionsService(store, () => T0 + 3_600_000);
    const members = ["a", "b", "c", "d"];
    store.members.set("g", members);
    const [goal] = goalsFor("g", goalPeriod(T0).key, members.length);
    store.cards.set("g", Array.from({ length: goal.target }, (_, i) => card({ creatorId: i % 2 ? "a" : "b", nickname: `Perso ${i}`, tags: [goal.key] })));
    const r = await svc.sync("g");
    assert.ok(r.goals[0].done);
    assert.ok((store.coins.get("g:c") ?? 0) >= 60, "même ceux qui n'ont rien capturé");
    assert.ok((store.coins.get("g:a") ?? 0) > (store.coins.get("g:c") ?? 0));
  });
});
