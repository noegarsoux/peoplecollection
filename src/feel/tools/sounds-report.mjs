/**
 * Fabrique chaque son hors ligne dans Chromium et affiche crête, niveau moyen et durée.
 * Personne n'écoute ici : c'est une mesure, pas un jugement. Elle attrape les sons muets,
 * saturés ou trop longs. Le réglage final se fait à l'oreille, dans /lab/sensations.
 *
 *   node src/feel/tools/sounds-report.mjs           tableau
 *   node src/feel/tools/sounds-report.mjs --check   sort en erreur si un son dépasse les bornes
 */
import { readFile } from "node:fs/promises";
import { createRequire, stripTypeScriptTypes } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Playwright n'est pas une dépendance du projet : `npm i -D playwright` ou une installation globale suffit.
const { chromium } = createRequire(import.meta.url)("playwright");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route("http://feel.test/**", async (route) => {
  const url = new URL(route.request().url());
  if (url.pathname === "/") return route.fulfill({ contentType: "text/html", body: "<!doctype html><title>sons</title>" });
  try {
    const src = await readFile(path.join(root, url.pathname), "utf8");
    return route.fulfill({ contentType: "application/javascript", body: stripTypeScriptTypes(src) });
  } catch (e) {
    return route.fulfill({ status: 404, body: String(e) });
  }
});
page.on("pageerror", (e) => console.error("page:", e.message));
await page.goto("http://feel.test/");

const rows = await page.evaluate(async () => {
  const { renderOffline } = await import("/audio/engine.ts");
  const { SOUNDS } = await import("/audio/sounds.ts");
  const out = [];
  for (const [id, def] of Object.entries(SOUNDS)) {
    const ranks = id.startsWith("reveal.") ? [0, 1, 2, 3, 4, 5] : [undefined];
    for (const rank of ranks) {
      const r = await renderOffline(id, rank === undefined ? {} : { rank });
      // Centre de gravité spectral approximatif (taux de passages par zéro).
      const d = r.buffer.getChannelData(0);
      let zc = 0;
      for (let i = 1; i < d.length; i++) if ((d[i - 1] < 0) !== (d[i] < 0)) zc++;
      out.push({ id: rank === undefined ? id : `${id} #${rank}`, family: def.family, bus: def.bus, peak: r.peakDb, rms: r.rmsDb, dur: r.duration, zc });
    }
  }
  for (const text of ["Vingt-sept poses, et après on me jette.", "Tu es sûr ?"]) {
    const r = await renderOffline("voice", { text });
    out.push({ id: `voix « ${text.slice(0, 18)}… »`, family: "Jetable", bus: "voice", peak: r.peakDb, rms: r.rmsDb, dur: r.duration, zc: 0 });
  }
  return out;
});
await browser.close();

const f = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : "-inf").padStart(7);
let bad = 0;
let family = "";
for (const r of rows) {
  if (r.family !== family) {
    family = r.family;
    console.log(`\n${family}`);
  }
  const problems = [];
  if (!Number.isFinite(r.peak) || r.peak < -34) problems.push("trop faible");
  if (r.peak > -1.5) problems.push("trop fort");
  if (r.dur > 3.2) problems.push("trop long");
  if (problems.length) bad++;
  console.log(`  ${r.id.padEnd(28)} crête ${f(r.peak)} dB   moyen ${f(r.rms)} dB   ${f(r.dur, 2)} s  ${problems.join(", ")}`);
}
console.log(`\n${rows.length} rendus, ${bad} hors bornes.`);
if (check && bad) process.exit(1);
