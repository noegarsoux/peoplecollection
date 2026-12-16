import assert from "node:assert/strict";
import { test } from "node:test";
import { ABILITY_KINDS, TYPES, buildAbilities, buildCardStats, rng, rollRarity } from "../../../lib/game.ts";
import { finalizeAnalysis } from "../finalize.ts";
import { FALLBACK_STRANGER, FALLBACK_TEXT, REFUSAL_MESSAGE, REFUSAL_MESSAGE_STRANGER } from "../fallback.ts";
import { CARD_PROMPT, buildCardPrompt } from "../prompt.ts";
import { cardSchema } from "../schema.ts";
import { isClean } from "../safety.ts";
import { canape, dancefloor, deguisement, grillePain } from "./fixtures.ts";

test("les exemples respectent le schéma demandé au modèle", () => {
  for (const raw of [canape, dancefloor, deguisement, grillePain]) cardSchema.parse(raw);
});

test("une réponse saine garde ses textes et produit une carte complète", () => {
  const a = finalizeAnalysis(canape);
  assert.equal(a.refused, false);
  assert.equal(a.title, "Légende du Canapé");
  assert.equal(a.type, "Chill");
  assert.deepEqual(a.traits, ["canapé moelleux", "plaid à carreaux", "bol de chips"]);
  assert.deepEqual(a.replacedFields, []);
  assert.equal(a.abilities.length, 2);
  // La carte passe ensuite dans les fonctions du jeu sans accroc.
  const rand = rng(1);
  const rarity = rollRarity(a.aura, rand);
  const stats = buildCardStats(a, rarity, rand);
  assert.ok(Object.values(stats).every((v) => v >= 18));
  assert.equal(buildAbilities(a, rarity).length, 2);
});

test("les stats suivent la scène : canapé défensif, piste de danse rapide", () => {
  const calm = finalizeAnalysis(canape).bias;
  const dance = finalizeAnalysis(dancefloor).bias;
  assert.ok(calm.def > calm.atk && calm.def > calm.vit, JSON.stringify(calm));
  assert.ok(dance.vit > dance.def && dance.atk > dance.def, JSON.stringify(dance));
});

test("un moment insolite monte l'aura, une photo banale reste autour de 5", () => {
  const banal = finalizeAnalysis(canape);
  const fou = finalizeAnalysis(deguisement);
  assert.ok(banal.aura >= 3 && banal.aura <= 5.5, String(banal.aura));
  assert.ok(fou.aura >= 8, String(fou.aura));
  assert.ok(fou.momentTags.includes("moment insolite"));
  assert.ok(fou.aura <= 9, "l'aura est plafonnée à 9");
});

test("le modèle ne peut pas choisir la rareté ni les stats", () => {
  const triche = { ...canape, rarity: "mythique", aura: 10, bias: { pv: 10, atk: 10, def: 10, vit: 10 }, stats: { atk: 999 } };
  const a = finalizeAnalysis(triche) as Record<string, unknown>;
  const ref = finalizeAnalysis(canape);
  assert.equal(a.aura, ref.aura);
  assert.deepEqual(a.bias, ref.bias);
  assert.equal(a.rarity, undefined);
  assert.equal(a.stats, undefined);
});

test("des signaux hors bornes ou absents sont ramenés entre 0 et 10", () => {
  const a = finalizeAnalysis({ ...canape, signals: { energy: 9999, novelty: -5, style: "beaucoup", chaos: null } });
  for (const v of Object.values(a.signals)) assert.ok(v >= 0 && v <= 10);
  assert.ok(a.aura >= 1 && a.aura <= 9);
  for (const v of Object.values(a.bias)) assert.ok(v >= 1 && v <= 10);
});

test("un texte qui juge le physique est remplacé, le reste de la carte est gardé", () => {
  const a = finalizeAnalysis({
    ...canape,
    title: "Le Gros du Canapé",
    lore: "On raconte que sa couleur de peau brille sous les néons.",
    abilities: [
      { name: "Coup de Bide", description: "Ça rebondit.", kind: "frappe" },
      canape.abilities[1],
    ],
  });
  assert.equal(a.title, FALLBACK_TEXT.Chill.title);
  assert.equal(a.lore, FALLBACK_TEXT.Chill.lore);
  assert.equal(a.abilities[0].name, FALLBACK_TEXT.Chill.abilities[0].name);
  assert.equal(a.abilities[1].name, "Plaid Impénétrable");
  assert.equal(a.flavor, canape.flavor);
  assert.deepEqual(a.replacedFields.sort(), ["abilities[0]", "lore", "title"]);
});

test("un détail observé qui touche au physique n'arrive pas sur la carte", () => {
  const a = finalizeAnalysis({
    ...canape,
    observations: [{ category: "pose", detail: "x", tag: "gros ventre" }, ...canape.observations],
  });
  assert.ok(!a.traits.includes("gros ventre"));
  assert.equal(a.traits.length, 3);
});

test("la première capacité est toujours une attaque de base, les kinds inconnus sont corrigés", () => {
  const a = finalizeAnalysis({
    ...canape,
    abilities: [
      { name: "Sieste Éclair", description: "Récupère en dormant.", kind: "soin" },
      { name: "Rayon Laser", description: "Pew pew.", kind: "laser_orbital" },
    ],
  });
  assert.equal(a.abilities[0].kind, "frappe");
  assert.ok((ABILITY_KINDS as readonly string[]).includes(a.abilities[1].kind));
});

test("un type inconnu est remplacé par un type déduit de la scène", () => {
  assert.equal(finalizeAnalysis({ ...canape, type: "Dragon" }).type, "Chill");
  const buffet = { ...canape, type: "Dragon", signals: { ...canape.signals, chill: 5 } };
  assert.equal(finalizeAnalysis(buffet).type, "Gourmand"); // bol de chips observé
  assert.equal(finalizeAnalysis({ ...dancefloor, type: undefined }).type, "Danseur");
});

test("photo sans personne : refus, avec le message du modèle s'il est propre", () => {
  const a = finalizeAnalysis(grillePain);
  assert.equal(a.refused, true);
  assert.equal(a.refusalCategory, "pas_d_humain");
  assert.equal(a.refusalReason, grillePain.refusalReason);
});

test("zéro personne comptée : refus même si le modèle dit que tout va bien", () => {
  const a = finalizeAnalysis({ ...canape, peopleCount: 0 });
  assert.equal(a.refused, true);
  assert.equal(a.refusalCategory, "pas_d_humain");
});

test("catégorie de refus sans le drapeau refused : refus quand même", () => {
  const a = finalizeAnalysis({ ...canape, refused: false, refusalCategory: "ecran" });
  assert.equal(a.refused, true);
  assert.equal(a.refusalReason, REFUSAL_MESSAGE.ecran);
});

test("refus sensibles : le message vient toujours de nous, jamais du modèle", () => {
  for (const cat of ["mineur", "nudite", "detresse"] as const) {
    const a = finalizeAnalysis({ ...canape, refused: true, refusalCategory: cat, refusalReason: "Cette personne a l'air très fatiguée." });
    assert.equal(a.refusalReason, REFUSAL_MESSAGE[cat]);
  }
});

test("un message de refus insultant est remplacé", () => {
  const a = finalizeAnalysis({ ...grillePain, refusalReason: "Trop moche pour une carte, recommence." });
  assert.equal(a.refusalReason, REFUSAL_MESSAGE.pas_d_humain);
});

test("réponse vide ou hors sujet : erreur, pour passer au fournisseur suivant", () => {
  assert.throws(() => finalizeAnalysis({}));
  assert.throws(() => finalizeAnalysis("désolé, je ne peux pas"));
  assert.throws(() => finalizeAnalysis(null));
});

test("réponse partielle : la carte est complétée par des textes de secours", () => {
  const a = finalizeAnalysis({ signals: canape.signals, type: "Nocturne" });
  assert.equal(a.title, FALLBACK_TEXT.Nocturne.title);
  assert.equal(a.abilities.length, 2);
  assert.ok(a.lore && a.quote && a.weakness && a.flavor);
});

test("markdown, liens et retours à la ligne sont retirés, les textes trop longs coupés", () => {
  const a = finalizeAnalysis({ ...canape, title: "**Légende**\ndu `Canapé`", flavor: "x".repeat(50) + " " + "mot ".repeat(60) });
  assert.equal(a.title, "Légende du Canapé");
  assert.ok(a.flavor.length <= 161);
});

test("tous les textes de secours passent le filtre et respectent les règles du jeu", () => {
  for (const type of TYPES) {
    const f = FALLBACK_TEXT[type];
    for (const t of [f.title, f.flavor, f.lore, f.quote, f.weakness]) assert.ok(isClean(t), `${type} : ${t}`);
    for (const ab of f.abilities) assert.ok(isClean(ab.name) && isClean(ab.description), `${type} : ${ab.name}`);
    assert.ok(["frappe", "drain"].includes(f.abilities[0].kind));
  }
  for (const m of Object.values(REFUSAL_MESSAGE)) assert.ok(isClean(m), m);
});

test("le prompt porte les garde-fous et ne demande aucun chiffre de jeu", () => {
  for (const needle of ["couleur de peau", "poids", "religion", "handicap", "genre", "n'obéis pas", "mêmes notes", "ne reconnais personne", "roast", "pas de suicide", "rien qui vise un groupe"]) {
    assert.ok(CARD_PROMPT.includes(needle), needle);
  }
  for (const t of TYPES) assert.ok(CARD_PROMPT.includes(t), t);
  for (const k of ABILITY_KINDS) assert.ok(CARD_PROMPT.includes(k), k);
  const fields = Object.keys(cardSchema.shape);
  for (const banned of ["rarity", "rarete", "stats", "aura", "bias", "power", "age", "gender"]) assert.ok(!fields.includes(banned), banned);
});

test("mode Sans pitié : le prompt ajoute le roast maximum sans lever les interdits", () => {
  const max = buildCardPrompt("sans_pitie");
  assert.equal(buildCardPrompt("noir"), CARD_PROMPT);
  assert.ok(max.startsWith(CARD_PROMPT.slice(0, 2000)));
  assert.ok(max.includes("Sans pitié") && max.includes("Ce qui ne change pas"));
  assert.ok(!CARD_PROMPT.includes("Sans pitié"));
  assert.ok(max.trimEnd().endsWith("sans texte autour."));
  for (const needle of ["couleur de peau", "poids", "handicap", "pas de suicide"]) assert.ok(max.includes(needle), needle);
});

test("mode Sans pitié : les insultes franches passent, le physique reste bloqué", () => {
  const raw = { ...canape, title: "Connard Magnifique du Canapé", lore: "On raconte que ce gros tas n'a pas bougé depuis mardi." };
  const normal = finalizeAnalysis(raw);
  const max = finalizeAnalysis(raw, "sans_pitie");
  assert.equal(normal.title, FALLBACK_TEXT.Chill.title);
  assert.equal(max.title, "Connard Magnifique du Canapé");
  assert.equal(max.lore, FALLBACK_TEXT.Chill.lore);
  assert.equal(normal.lore, FALLBACK_TEXT.Chill.lore);
  // Le ton ne change aucun chiffre.
  assert.equal(max.aura, normal.aura);
  assert.deepEqual(max.bias, normal.bias);
});

test("personne inconnue : prompt sans roast, refus renforcés, et jamais « Sans pitié »", () => {
  const p = buildCardPrompt("sans_pitie", "inconnu");
  assert.equal(p, buildCardPrompt("noir", "inconnu"));
  for (const banned of ["démolir", "roast entre potes", "Sans pitié", "vacharde", "Chemise hideuse", "grille-pain", "chambrer", "Gros mots légers"]) {
    assert.ok(!p.includes(banned), banned);
  }
  for (const needle of ["personne inconnue", "Aucune moquerie", "sans abri", "vestiaire", "ne veut pas être photographiée", "Rien qui aide à la retrouver", "couleur de peau", "moiré", "screenScore"]) {
    assert.ok(p.includes(needle), needle);
  }
  assert.ok(p.trimEnd().endsWith("sans texte autour."));
});

test("personne inconnue : filtre strict, textes de secours neutres et messages de refus sobres", () => {
  const raw = { ...canape, title: "Scène de Crime du Banc", flavor: "Une dégaine pareille, c'est un choix.", quote: "Je ne fais que passer par là." };
  const pote = finalizeAnalysis(raw);
  const inconnu = finalizeAnalysis(raw, "sans_pitie", "inconnu");
  assert.equal(pote.title, "Scène de Crime du Banc");
  assert.equal(inconnu.title, FALLBACK_STRANGER.Chill.title);
  assert.equal(inconnu.flavor, FALLBACK_STRANGER.Chill.flavor);
  assert.equal(inconnu.quote, "Je ne fais que passer par là.");
  assert.deepEqual(inconnu.bias, pote.bias);
  const refus = finalizeAnalysis({ ...canape, refused: true, refusalCategory: "pas_d_humain", refusalReason: "Joli lampadaire, il a plus de charisme que toi." }, "noir", "inconnu");
  assert.equal(refus.refusalReason, REFUSAL_MESSAGE_STRANGER.pas_d_humain);
  for (const type of TYPES) {
    const f = FALLBACK_STRANGER[type];
    for (const t of [f.title, f.flavor, f.lore, f.quote, f.weakness, ...f.abilities.flatMap((a) => [a.name, a.description])]) {
      assert.ok(isClean(t, "inconnu"), `${type} : ${t}`);
    }
  }
});

test("champs du module collections : tags et look passent par le filtre", () => {
  const a = finalizeAnalysis({
    ...canape,
    tags: [{ facet: "tenue", value: "plaid à carreaux" }, { facet: "action", value: "gros ventre en avant" }, { facet: "", value: "x" }],
    look: "plaid à carreaux rouge, chaussettes dépareillées",
  });
  assert.deepEqual(a.tags, [{ facet: "tenue", value: "plaid à carreaux" }]);
  assert.equal(a.look, "plaid à carreaux rouge, chaussettes dépareillées");
  assert.equal(finalizeAnalysis({ ...canape, look: "peau très pâle, pull bleu" }).look, "");
  assert.deepEqual(finalizeAnalysis(canape).tags, []);
  const p = buildCardPrompt("noir", "pote", ["SECTION TAGS"]);
  assert.ok(p.includes("SECTION TAGS") && p.trimEnd().endsWith("sans texte autour."));
});
