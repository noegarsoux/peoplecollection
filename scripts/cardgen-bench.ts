// Rapport d'équilibrage de la génération de cartes. Lancer : npm run bench:cardgen
// Les mêmes mesures sont vérifiées avec des seuils dans src/cardgen/__tests__/balance.test.ts.

import { RARITIES } from "../lib/game.ts";
import {
  PROFILES,
  fallbackTypeDistribution,
  rarityDistribution,
  rarityMatchup,
  sameRarityReport,
  statReport,
  typeAdvantage,
} from "../src/cardgen/bench.ts";
import type { Profile } from "../src/cardgen/bench.ts";

const pct = (x: number) => `${(x * 100).toFixed(1).padStart(5)} %`;
const row = (label: string, o: Record<string, number>) =>
  console.log(`  ${label.padEnd(22)}${Object.entries(o).map(([k, v]) => `${k} ${pct(v)}`).join("  ")}`);

console.log("\n1. Rareté selon la façon dont le modèle note (40 000 photos par profil)");
console.log("   Référence du jeu : " + RARITIES.map((r) => `${r.id} ${r.weight} %`).join(", "));
for (const p of Object.keys(PROFILES) as Profile[]) row(p, rarityDistribution(p, 40000));

console.log("\n2. Répartition des stats (12 000 cartes)");
const s = statReport(12000);
row("part moyenne", s.share);
row("stat dominante", s.dominant);
console.log(`  écart max au budget ${pct(s.maxBudgetGap)}, stat la plus basse ${s.minStat}, plus grosse part ${pct(s.maxShare)}`);

for (const size of [1, 3] as const) {
  const r = sameRarityReport(8000, size);
  console.log(`\n3. Combats à rareté égale, ${size} contre ${size} (8 000 combats, ${r.rounds.toFixed(1)} tours en moyenne)`);
  row("joue en premier", r.side);
  row("stat dominante", r.dominant);
  row("type", r.type);
  row("attaque de base", r.kind1);
  row("capacité spéciale", r.kind2);
}

console.log("\n4. Écart de rareté, 3 contre 3 (2 000 combats par duel) : victoires de l'équipe la plus rare");
const ids = RARITIES.map((r) => r.id);
for (let i = 1; i < ids.length; i++) {
  console.log(`  ${ids[i].padEnd(12)} bat ${ids[i - 1].padEnd(12)} ${pct(rarityMatchup(ids[i], ids[i - 1], 2000, 3))}   bat commune ${pct(rarityMatchup(ids[i], ids[0], 2000, 3))}`);
}

console.log(`\n5. Avantage de type seul (cartes identiques, 1 contre 1) : ${pct(typeAdvantage(4000))}`);

console.log("\n6. Type de secours quand le modèle n'en donne pas de valide (20 000 scènes)");
row("répartition", fallbackTypeDistribution(20000));
console.log("");
