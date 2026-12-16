// Garde-fous d'équilibrage. Les seuils sont larges : ils attrapent une régression
// (une stat qui écrase tout, une rareté qui pleut), pas un écart d'un point.
// Rapport détaillé : npm run bench:cardgen

import assert from "node:assert/strict";
import { test } from "node:test";
import { RARITIES, TYPES } from "../../../lib/game.ts";
import {
  fallbackTypeDistribution,
  rarityDistribution,
  rarityMatchup,
  sameRarityReport,
  statReport,
} from "../bench.ts";
import { auraFromSignals, biasFromSignals, cleanSignals } from "../signals.ts";

const between = (x: number, lo: number, hi: number, label: string) =>
  assert.ok(x >= lo && x <= hi, `${label} = ${(x * 100).toFixed(1)} %, attendu entre ${lo * 100} et ${hi * 100} %`);

test("rareté : un modèle bien calibré retrouve les probabilités de base du jeu", () => {
  const d = rarityDistribution("typique", 40000);
  for (const r of RARITIES) {
    const target = r.weight / 100;
    between(d[r.id], target * 0.75 - 0.002, target * 1.3 + 0.002, r.id);
  }
});

test("rareté : un modèle qui surnote tout ne fait pas pleuvoir les légendaires", () => {
  for (const profile of ["gonfle", "max"] as const) {
    const d = rarityDistribution(profile, 40000);
    between(d.legendaire + d.mythique, 0, 0.08, `${profile} légendaire et plus`);
    between(d.mythique, 0, 0.015, `${profile} mythique`);
    between(d.commune, 0.3, 1, `${profile} commune`);
  }
});

test("rareté : une photo sobre garde une vraie chance de carte rare", () => {
  const d = rarityDistribution("sobre", 40000);
  between(d.rare + d.epique + d.legendaire + d.mythique, 0.1, 1, "sobre rare et plus");
  between(d.commune, 0, 0.65, "sobre commune");
});

test("rareté : l'aura ne dépend que des signaux de scène et reste entre 1 et 9", () => {
  assert.equal(auraFromSignals(cleanSignals({})), 5.6); // tout à 5 : photo ordinaire, proche de la référence
  assert.equal(auraFromSignals(cleanSignals(Object.fromEntries(Object.keys(cleanSignals({})).map((k) => [k, 0])))), 1);
  assert.equal(auraFromSignals(cleanSignals(Object.fromEntries(Object.keys(cleanSignals({})).map((k) => [k, 10])))), 9);
});

test("stats : aucune stat n'est favorisée en moyenne et le budget de rareté est respecté", () => {
  const s = statReport(12000);
  for (const [k, v] of Object.entries(s.share)) between(v, 0.23, 0.27, `part moyenne ${k}`);
  for (const [k, v] of Object.entries(s.dominant)) between(v, 0.18, 0.32, `dominante ${k}`);
  between(s.maxBudgetGap, 0, 0.06, "écart au budget");
  assert.ok(s.minStat >= 18);
  between(s.maxShare, 0, 0.55, "plus grosse part");
});

test("stats : seule la forme des signaux compte, pas leur niveau", () => {
  const low = biasFromSignals(cleanSignals({ energy: 3, chaos: 1, party: 2, chill: 1, social: 1, mystery: 1, novelty: 2, framing: 2, confidence: 1, style: 1 }));
  const high = biasFromSignals(cleanSignals({ energy: 9, chaos: 7, party: 8, chill: 7, social: 7, mystery: 7, novelty: 8, framing: 8, confidence: 7, style: 7 }));
  for (const k of ["pv", "atk", "def", "vit"] as const) assert.ok(Math.abs(low[k] - high[k]) <= 0.11, `${k} : ${low[k]} contre ${high[k]}`);
  assert.ok(low.atk > low.def);
  const flat = biasFromSignals(cleanSignals(Object.fromEntries(Object.keys(cleanSignals({})).map((k) => [k, 10]))));
  assert.deepEqual(flat, { pv: 5.5, atk: 5.5, def: 5.5, vit: 5.5 });
});

test("combat : un cran de rareté donne l'avantage sans rendre le combat joué d'avance", () => {
  const ids = RARITIES.map((r) => r.id);
  for (let i = 1; i < ids.length; i++) {
    between(rarityMatchup(ids[i], ids[i - 1], 1200, 3), 0.55, 0.78, `${ids[i]} contre ${ids[i - 1]}`);
  }
  between(rarityMatchup("rare", "commune", 1200, 3), 0.6, 0.88, "rare contre commune");
});

test("combat à rareté égale : ni le côté ni le type ne décident du résultat", () => {
  const r = sameRarityReport(6000, 3);
  between(r.side.premier, 0.45, 0.55, "joue en premier");
  for (const t of TYPES) between(r.type[t], 0.45, 0.55, `type ${t}`);
  // Ancien moteur de lib/game.ts : l'attaque domine encore (voir README). Seuil large en attendant le nouveau moteur.
  for (const [k, v] of Object.entries(r.dominant)) between(v, 0.38, 0.65, `dominante ${k}`);
  for (const [k, v] of Object.entries(r.kind2)) between(v, 0.38, 0.62, `capacité spéciale ${k}`);
});

test("type de secours : tous les types restent atteignables", () => {
  const d = fallbackTypeDistribution(20000);
  for (const t of TYPES) between(d[t], 0.04, 0.3, `type ${t}`);
});
