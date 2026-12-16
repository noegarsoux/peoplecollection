// Outils du parcours de bout en bout : un téléphone émulé (Pixel 7, caméra factice) piloté par Playwright.
// Playwright n'est pas une dépendance du projet : `npm i --no-save playwright && npx playwright install chromium`.
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";

function loadPlaywright() {
  for (const from of [import.meta.url, `${process.cwd()}/`]) {
    try {
      return createRequire(from)("playwright");
    } catch {}
  }
  console.error("Playwright introuvable. Installe-le sans toucher au package.json :\n  npm i --no-save playwright && npx playwright install chromium");
  process.exit(2);
}
const { chromium, devices } = loadPlaywright();

/** Adresse du jeu à tester (serveur local lancé avec le Redis de développement). */
export const BASE = (process.env.E2E_BASE || "http://127.0.0.1:3000").replace(/\/$/, "");
/** Dossier des captures d'écran : un sous-dossier daté par passage, dans .data/e2e (ignoré par git) ou E2E_SHOTS. */
const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
export const SHOTS = resolve(process.env.E2E_SHOTS || ".data/e2e", stamp);
mkdirSync(SHOTS, { recursive: true });

export async function launch(extraArgs = []) {
  return chromium.launch({
    // Caméra factice : la capture n'accepte que l'appareil photo en direct, jamais la galerie.
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", ...extraArgs],
  });
}

/** Un téléphone : son contexte (cookies séparés), sa page, et les erreurs vues par le navigateur. */
export async function phone(browser, opts = {}) {
  const ctx = await browser.newContext({ ...devices["Pixel 7"], locale: "fr-FR", timezoneId: "Europe/Paris", permissions: ["camera"], ...opts });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(`[console] ${m.text()}`); });
  page.on("pageerror", (e) => errors.push(`[pageerror] ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400 && r.url().includes("/api/")) errors.push(`[http ${r.status()}] ${r.request().method()} ${r.url().replace(BASE, "")}`); });
  return { ctx, page, errors };
}

let n = 0;
export async function shot(page, name, opts = {}) {
  const file = resolve(SHOTS, `${String(++n).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: file, fullPage: false, ...opts });
  return file;
}

export async function signup(page, username, password = "secret123", tone = "noir") {
  await page.goto(BASE + "/");
  await page.waitForSelector("text=Créer un compte");
  await page.fill('input[autocomplete="username"]', username);
  await page.fill('input[type="password"]', password);
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/auth/register") && r.request().method() === "POST"),
    page.click('button:has-text("C\'est parti")'),
  ]);
  if (res.status() !== 200) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`inscription de ${username} refusée (${res.status()} ${body.error ?? ""}). Sur une base déjà remplie, relance avec E2E_SUFFIX=2 ou redémarre « npm run dev:redis ».`);
  }
  await page.waitForSelector("text=ce jeu est méchant");
  await page.check('input[type="checkbox"]');
  if (tone === "sans_pitie") await page.click('button[role="radio"]:has-text("Sans pitié")');
  await page.click("form button.btn.block");
  await page.waitForSelector(`text=Salut ${username}`);
}
export async function createGroup(page, name) {
  await page.fill('input[placeholder^="Ex. La bande"]', name);
  await page.click('button:has-text("Créer")');
  await page.waitForSelector("nav.tabs");
}
export async function joinGroup(page, code) {
  await page.fill('input[placeholder^="Ex. K7PX2M"]', code);
  await page.click('button:has-text("Rejoindre")');
  await page.waitForSelector("nav.tabs");
}
/** Change d'onglet par son libellé : Collection, Combat, Photo, Quêtes, QG. */
export const tab = async (page, label) => {
  await page.click(`nav.tabs button:has-text("${label}")`);
  await page.waitForTimeout(400);
};

/**
 * Capture depuis l'onglet Photo. opts : { kind: "inconnu" | "pote", nickname, subject (pseudo du joueur tagué),
 * asked (l'inconnu·e a dit oui), beforeSubmit (fonction appelée avec la page, formulaire rempli) }.
 */
export async function capture(page, opts = {}) {
  await tab(page, "Photo");
  await page.click("main .drop");
  // Par rôle et nom accessible : le déclencheur peut devenir un bouton rond dont le texte est masqué.
  const shutter = page.getByRole("button", { name: "Prendre la photo", disabled: false });
  await shutter.waitFor({ timeout: 15000 });
  await page.waitForTimeout(1700); // le jeton de capture refuse un envoi moins de 1,5 s après l'ouverture
  await shutter.click();
  await page.waitForSelector('[aria-label="Qui est sur la photo"]');
  // Le formulaire garde le dernier choix (pote ou inconnu) : on le fixe toujours.
  if (opts.kind === "pote") {
    await page.click('button.chip:has-text("Un pote")');
    if (opts.subject) await page.selectOption("main select", { label: opts.subject });
  } else {
    await page.click('button.chip:has-text("Un·e inconnu·e")');
    if (opts.asked) await page.check('main .panel input[name="strangerConsent"]');
  }
  if (opts.nickname) await page.fill("main .panel input:not([type=checkbox])", opts.nickname);
  // Accord du pote, ou charte de la chasse pour un·e inconnu·e : obligatoire dans les deux cas.
  await page.check(`main .panel input[name="${opts.kind === "pote" ? "consent" : "charter"}"]`);
  if (opts.beforeSubmit) await opts.beforeSubmit(page);
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/capture") && r.request().method() === "POST", { timeout: 90000 }),
    page.click('button:has-text("Générer la carte")'),
  ]);
  const json = await res.json().catch(() => ({}));
  return { status: res.status(), json };
}
export async function closeSheet(page) {
  const b = page.locator(".sheet-close");
  if (await b.count()) await b.first().click();
  await page.waitForTimeout(200);
}
