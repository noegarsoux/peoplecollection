#!/usr/bin/env node
// Parcours complet à deux joueurs, chacun dans son téléphone émulé (Pixel 7), contre un serveur local :
// inscription, groupe, captures (inconnu, pote, accord), fiche, combat contre un bot, duel en direct,
// échange, marché, soirée, quêtes, chasse, vie privée (lien, retrait, suppression), navigation.
//
//   npm run dev:redis                                  # dans un terminal (base vide à chaque lancement)
//   npm run build && npx next start -p 3000            # dans un autre, avec le .env.local du README
//   npm run test:e2e                                   # E2E_BASE=http://127.0.0.1:3000 par défaut
//
// Le script laisse une base remplie : on peut ensuite se connecter en Alice ou Bob (mot de passe
// « secret123 ») pour regarder le jeu avec des données. Captures d'écran dans .data/e2e/<date-heure>/.
// Variables : E2E_BASE, E2E_SHOTS, E2E_SUFFIX (suffixe des pseudos pour rejouer sur une base déjà
// remplie), E2E_REDIS_PORT (6390, pour vérifier qu'une suppression ne laisse aucune clé),
// E2E_SKIP (expression régulière sur le nom des étapes à sauter, par exemple E2E_SKIP="combat|duel"
// pour un passage rapide sans jouer les matchs : les étapes suivantes n'en dépendent pas).
import { launch, phone, shot, signup, createGroup, joinGroup, tab, capture, BASE, SHOTS } from "./lib.mjs";
import { execFileSync } from "node:child_process";

const SUFFIX = process.env.E2E_SUFFIX || "";
const ALICE = `Alice${SUFFIX}`;
const BOB = `Bob${SUFFIX}`;
const PASSWORD = "secret123";

const results = [];
const skipped = [];
const pages = [];
const SKIP = process.env.E2E_SKIP ? new RegExp(process.env.E2E_SKIP, "i") : null;
const log = (...a) => console.log(...a);
async function step(name, fn) {
  if (SKIP?.test(name)) {
    skipped.push(name);
    log(`SAUTÉ ${name}`);
    return;
  }
  const t = Date.now();
  try {
    const note = await fn();
    results.push({ name, ok: true, note });
    log(`PASS  ${name}${note ? `  (${note})` : ""}  [${Date.now() - t} ms]`);
  } catch (e) {
    results.push({ name, ok: false, note: String(e.message).split("\n")[0] });
    log(`FAIL  ${name}: ${String(e.message).split("\n").slice(0, 3).join(" | ")}`);
    // Une fiche restée ouverte bloquerait les clics des étapes suivantes : on la referme.
    for (const p of pages) await p.locator(".sheet-close").first().click({ timeout: 800 }).catch(() => {});
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
// Clés Redis qui parlent encore d'une carte : null si redis-cli n'est pas disponible (vérification sautée).
function keysMentioning(id) {
  try {
    const out = execFileSync("redis-cli", ["-p", String(process.env.E2E_REDIS_PORT || 6390), "--scan", "--pattern", `*${id}*`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    return out ? out.split("\n") : [];
  } catch {
    return null;
  }
}
const traces = (id) => {
  const keys = keysMentioning(id);
  if (keys === null) return "clés Redis non vérifiées (redis-cli absent)";
  assert(keys.length === 0, `il reste des clés pour ${id} : ${keys.join(", ")}`);
  return "aucune clé restante";
};
const get = (page, path) => page.evaluate(async (p) => { const r = await fetch(p, { cache: "no-store" }); return { status: r.status, body: await r.json().catch(() => null) }; }, path);
const post = (page, path, body) => page.evaluate(async ([p, b]) => { const r = await fetch(p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; }, [path, body]);
const text = async (loc) => (await loc.innerText()).replace(/\s+/g, " ").trim();
const badge = async (page, label) => {
  const b = page.locator(`nav.tabs button:has-text("${label}") .tab-badge`);
  return (await b.count()) ? Number((await b.innerText()).replace("+", "")) : 0;
};

// Révèle la carte après une capture et attend le butin.
async function reveal(page) {
  await page.waitForSelector('[aria-label="Révéler la carte"]', { timeout: 10000 });
  // La carte scellée flotte en continu : un clic « forcé » évite d'attendre qu'elle soit immobile.
  await page.locator('[aria-label="Révéler la carte"]').click({ force: true });
  await page.waitForSelector(".loot-panel", { timeout: 15000 });
  await page.waitForTimeout(900);
  return text(page.locator(".loot-panel"));
}
async function captureAndReveal(page, opts) {
  const r = await capture(page, opts);
  assert(r.status === 200, `capture refusée : ${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  const loot = await reveal(page);
  return { ...r.json, loot };
}
// Joue un combat jusqu'au bout en choisissant le premier coup disponible.
async function playBattle(page, label, maxMs = 240000) {
  const end = Date.now() + maxMs;
  await page.waitForSelector(".bst-arena", { timeout: 20000 });
  let fast = false;
  let turns = 0;
  while (Date.now() < end) {
    if (await page.locator(".bst-end").count()) break;
    if (await page.locator(".bst-intro").count()) { await page.locator(".bst-intro").click({ force: true }).catch(() => {}); await page.waitForTimeout(250); continue; }
    if (await page.locator(".bst-cine").count()) { await page.locator(".bst-cine").click({ force: true }).catch(() => {}); await page.waitForTimeout(200); continue; }
    if (!fast && (await page.locator('[aria-label="Vitesse ×2"]').count())) { await page.locator('[aria-label="Vitesse ×2"]').click().catch(() => {}); fast = true; }
    const result = page.locator('button:has-text("Voir le résultat")');
    if (await result.count()) { await result.click().catch(() => {}); await page.waitForTimeout(300); continue; }
    const repl = page.locator('button:has-text("Choisir un remplaçant"):not([disabled])');
    if (await repl.count()) { await repl.click().catch(() => {}); await page.waitForTimeout(250); }
    const mate = page.locator(".bst-sheet .bst-mate:not([disabled])");
    if (await mate.count()) { await mate.first().click().catch(() => {}); await page.waitForTimeout(400); continue; }
    const move = page.locator(".bst-moves .bst-move:not([disabled])");
    if (await move.count()) { await move.first().click().catch(() => {}); turns++; await page.waitForTimeout(500); continue; }
    const guard = page.locator('.bst-actions .bst-act:not([disabled])');
    if (await guard.count()) { await guard.first().click().catch(() => {}); turns++; await page.waitForTimeout(500); continue; }
    await page.waitForTimeout(350);
  }
  await page.waitForSelector(".bst-end", { timeout: 5000 });
  const out = await text(page.locator(".bst-end-box"));
  await shot(page, `${label}-fin`);
  await page.click('.bst-end-box button:has-text("Continuer")');
  await page.waitForSelector(".bst-hub", { timeout: 10000 });
  return `${turns} choix · ${out.slice(0, 110)}`;
}
async function pickTeam(page, n = 3) {
  await tab(page, "Combat");
  await page.waitForSelector(".bst-roster-item");
  const picked = await page.locator(".bst-roster-item.bst-picked").count();
  const items = page.locator(".bst-roster-item:not(.bst-picked)");
  const need = Math.min(n - picked, await items.count());
  for (let i = 0; i < need; i++) await page.locator(".bst-roster-item:not(.bst-picked)").first().click();
  return page.locator(".bst-roster-item.bst-picked").count();
}

const browser = await launch();
const A = await phone(browser);
const B = await phone(browser);
const a = A.page, b = B.page;
pages.push(a, b);
let gid = "", code = "";
const ids = {};

try {
  // --- 1. Inscription et groupe ---------------------------------------------------------
  await step("Alice : inscription, choix du ton, création du groupe", async () => {
    await signup(a, ALICE, PASSWORD);
    await shot(a, "groupe-porte");
    await createGroup(a, "Les Zinzins");
    await a.waitForTimeout(600);
    gid = new URL(a.url()).searchParams.get("g");
    assert(gid, "le groupe n'est pas dans l'adresse");
    const st = await get(a, `/api/state?g=${gid}`);
    code = st.body.group.code;
    ids.alice = st.body.me.id;
    await shot(a, "collection-vide");
    return `groupe ${gid}, code ${code}`;
  });
  await step("Bob : inscription (ton Sans pitié) et arrivée avec le code", async () => {
    await signup(b, BOB, PASSWORD, "sans_pitie");
    await joinGroup(b, code);
    await b.waitForTimeout(500);
    const st = await get(b, `/api/state?g=${gid}`);
    ids.bob = st.body.me.id;
    assert(st.body.members.length === 2, "Bob n'est pas dans le groupe");
    return `2 joueurs`;
  });

  // --- 2. Captures --------------------------------------------------------------------------
  await step("Alice : capture d'un inconnu, révélation, butin", async () => {
    const before = (await get(a, `/api/state?g=${gid}`)).body.member;
    await tab(a, "Photo");
    await shot(a, "photo-avant");
    const r = await captureAndReveal(a, { kind: "inconnu" });
    await shot(a, "butin-inconnu");
    ids.aStranger = r.card.id;
    const after = (await get(a, `/api/state?g=${gid}`)).body.member;
    const gained = after.coins - before.coins;
    const shown = Number((r.loot.match(/\+(\d+) jetons/) || [])[1]);
    assert(after.films === before.films - 1, `pellicule ${before.films} -> ${after.films}`);
    assert(gained === shown, `jetons affichés ${shown}, réellement gagnés ${gained}`);
    assert(r.card.subjectKind === "inconnu" && !r.card.subjectUserId, "la carte d'inconnu est liée à un compte");
    return `« ${r.card.title} » ${r.card.rarity}, +${gained} jetons, butin : ${r.loot.slice(0, 140)}`;
  });
  await step("Alice : fiche de la carte depuis le butin", async () => {
    await a.click('button:has-text("Voir la fiche")');
    await a.waitForSelector(".sheet .big .tcard");
    await a.waitForTimeout(700);
    await shot(a, "fiche-carte");
    const t = await text(a.locator(".sheet"));
    assert(/Point faible|Niveau 1/.test(t), "fiche incomplète");
    const box = await a.locator(".sheet .big").boundingBox();
    assert(box && box.height > 200, `la grande carte ne s'affiche pas (hauteur ${box?.height})`);
    await a.click(".sheet-close");
    return t.slice(0, 120);
  });
  await step("Alice : deux autres inconnus (équipe de 3)", async () => {
    await a.click('button:has-text("Encore une photo")');
    const r2 = await captureAndReveal(a, { kind: "inconnu", nickname: "Le Type au Chien" });
    await a.click('button:has-text("Encore une photo")');
    const r3 = await captureAndReveal(a, { kind: "inconnu" });
    ids.aCards = [ids.aStranger, r2.card.id, r3.card.id];
    await shot(a, "butin-3");
    return `${r2.card.nickname} (${r2.card.rarity}), ${r3.card.nickname} (${r3.card.rarity}) · butin 3 : ${r3.loot.slice(0, 160)}`;
  });
  await step("Bob : capture Alice (pote taguée, accord coché), publiée tout de suite", async () => {
    const r = await captureAndReveal(b, { kind: "pote", nickname: "Alicia", subject: ALICE });
    await shot(b, "butin-pote");
    ids.bPote = r.card.id;
    assert(r.card.subjectUserId === ids.alice, "Alice n'est pas taguée");
    assert(!r.pendingConsent, "la carte ne devrait pas attendre d'accord");
    return `« ${r.card.title} » ${r.card.rarity} · butin : ${r.loot.slice(0, 160)}`;
  });
  await step("Bob : deux inconnus, dont une qui a dit oui (bonus culot, dex de la rue)", async () => {
    await b.click('button:has-text("Encore une photo")');
    const r2 = await captureAndReveal(b, { kind: "inconnu" });
    assert(!r2.card.strangerConsent, "accord noté alors que la case n'était pas cochée");
    const hunt0 = (await get(b, `/api/engagement/state?g=${gid}`)).body;
    await b.click('button:has-text("Encore une photo")');
    const r3 = await captureAndReveal(b, {
      kind: "inconnu",
      nickname: "Madame Trottinette",
      asked: true,
      beforeSubmit: async (p) => {
        await p.locator('main .panel input[name="strangerConsent"]').scrollIntoViewIfNeeded();
        await shot(p, "photo-formulaire");
      },
    });
    await shot(b, "butin-culot");
    ids.bCards = [ids.bPote, r2.card.id, r3.card.id];
    ids.bAsked = r3.card.id;
    ids.bNotAsked = r2.card.id;
    assert(r3.card.strangerConsent === true, "l'accord de l'inconnue n'est pas sur la carte");
    assert(/culot/i.test(r3.loot), `le butin ne parle pas du bonus culot : ${r3.loot.slice(0, 160)}`);
    const hunt1 = (await get(b, `/api/engagement/state?g=${gid}`)).body;
    assert(hunt0.street.have === 0 && hunt1.street.have === 1, `dex de la rue : ${hunt0.street.have} -> ${hunt1.street.have}`);
    return `${r2.card.nickname} (sans accord : rien pour la chasse), ${r3.card.nickname} (accord : dex de la rue ${hunt1.street.have}/${hunt1.street.total}) · butin : ${r3.loot.slice(0, 150)}`;
  });

  // --- 3. Accord (vie privée) -----------------------------------------------------------------
  await step("Bob : réglage « Me demander d'abord » dans QG > Réglages", async () => {
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Réglages")');
    await b.waitForSelector('text=Me demander d\'abord');
    await b.click('label.soc-radio-card:has-text("Me demander d\'abord")');
    await b.waitForSelector('.toast:has-text("Préférences enregistrées")', { timeout: 8000 });
    await shot(b, "qg-reglages");
    return new URL(b.url()).hash;
  });
  await step("Alice capture Bob : la carte attend son accord et reste cachée du groupe", async () => {
    await tab(a, "Collection");
    const r = await captureAndReveal(a, { kind: "pote", nickname: "Bobby", subject: BOB });
    await shot(a, "butin-en-attente");
    ids.aPending = r.card.id;
    assert(r.pendingConsent === true, "pendingConsent attendu");
    assert(/attente/.test(r.loot), "le butin ne dit pas que la carte attend un accord");
    const stB = (await get(b, `/api/state?g=${gid}`)).body;
    const seenByBob = stB.cards.find((c) => c.id === ids.aPending);
    assert(seenByBob && seenByBob.pendingConsent, "Bob (photographié) doit voir la carte en attente");
    const photo = await a.evaluate(async (u) => (await fetch(u)).status, `/api/photo/${ids.aPending}?g=${gid}`);
    assert(photo === 200, `le créateur doit voir la photo (${photo})`);
    return "cachée du groupe, visible pour Alice et Bob";
  });
  await step("Bob : pastille sur QG, bandeau, puis accord donné", async () => {
    await b.reload();
    await b.waitForSelector("nav.tabs");
    await b.waitForTimeout(1500);
    const n = await badge(b, "QG");
    assert(n >= 1, `pastille QG attendue, vue : ${n}`);
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Fil")');
    await b.waitForSelector(".hq-alert");
    await shot(b, "qg-bandeau-accord");
    await b.click(".hq-alert");
    await b.waitForSelector(".soc-appearance.pending");
    await b.locator(".soc-appearance.pending").scrollIntoViewIfNeeded();
    await shot(b, "qg-apparitions");
    await b.click('.soc-appearance.pending button:has-text("Accepter")');
    await b.waitForSelector('.toast:has-text("validée")', { timeout: 8000 });
    await b.waitForTimeout(600);
    const home = (await get(b, `/api/home?g=${gid}`)).body;
    assert(home.consent === 0, `accords en attente : ${home.consent}`);
    return `pastille ${n}, carte validée`;
  });

  // --- 4. Combat ---------------------------------------------------------------------------------
  let ecoBefore;
  await step("Alice compose son équipe de 3", async () => {
    const n = await pickTeam(a, 3);
    assert(n === 3, `équipe de ${n}`);
    await a.waitForTimeout(400);
    await shot(a, "combat-equipe");
    // Les étiquettes de type doivent tenir dans les petites cartes des emplacements.
    const cut = await a.locator(".bst-pick-slot .bst-card-type").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    return `3 cartes${cut.length ? `, étiquettes abrégées : ${cut.join(", ")}` : ""}`;
  });
  await step("Alice : combat d'entraînement contre un bot", async () => {
    ecoBefore = (await get(a, `/api/economy/state?g=${gid}`)).body;
    await tab(a, "Combat");
    await a.waitForSelector(".bst-row-btns button");
    await a.locator(".bst-row-btns button").first().click();
    const out = await playBattle(a, "combat-bot");
    ids.botOutcome = /VICTOIRE/.test(out) ? "win" : /DÉFAITE/.test(out) ? "loss" : "draw";
    return out;
  });
  await step("Combat : l'économie et l'historique de la base ont bien reçu le match", async () => {
    const eco = (await get(a, `/api/economy/state?g=${gid}`)).body;
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const quests = [...eco.quests.daily, ...eco.quests.weekly].filter((q) => /combat|baston|gagne|duel/i.test(q.label)).map((q) => `${q.label} ${q.progress}/${q.target}`);
    const battles = st.battles.length;
    // Une égalité n'a pas de vainqueur : elle n'entre pas dans l'historique de la base (qui ne connaît que 0 ou 1).
    if (ids.botOutcome !== "draw") {
      assert(battles >= 1, "aucun combat dans l'historique de la base (K.battles)");
      assert(st.battles[0].baston === true, "le dernier combat n'est pas un match Baston");
    }
    assert(eco.level.xp > ecoBefore.level.xp, `l'économie n'a pas vu le combat (XP ${ecoBefore.level.xp} -> ${eco.level.xp})`);
    return `issue : ${ids.botOutcome}, historique base : ${battles} combat(s), XP joueur ${ecoBefore.level.xp} -> ${eco.level.xp}, quêtes : ${quests.join(" ; ") || "aucune quête de combat aujourd'hui"}`;
  });
  await step("Alice défie Bob en duel direct, Bob reçoit la pastille et accepte", async () => {
    await tab(a, "Combat");
    await a.locator('.bst-mode:has-text("Duel entre potes") .bst-foe-row button:has-text("Défier")').first().click();
    await a.waitForSelector('.toast:has-text("Défi envoyé")', { timeout: 8000 });
    await b.reload();
    await b.waitForSelector("nav.tabs");
    await b.waitForTimeout(1500);
    const n = await badge(b, "Combat");
    assert(n >= 1, `pastille Combat attendue chez Bob, vue : ${n}`);
    await shot(b, "pastille-combat");
    const team = await pickTeam(b, 3);
    assert(team >= 1, "Bob n'a pas d'équipe");
    await b.waitForSelector('text=Défis reçus');
    await shot(b, "defi-recu");
    await b.click('.list .item button:has-text("Accepter")');
    await b.waitForSelector(".bst-arena", { timeout: 15000 });
    return `pastille ${n}, équipe de ${team}`;
  });
  await step("Duel Alice contre Bob joué jusqu'au bout sur les deux téléphones", async () => {
    // Alice rouvre le match depuis « En cours » (sa liste se rafraîchit toutes les 10 s).
    await a.waitForSelector('.list .item button:has-text("À toi de jouer"), .list .item button:has-text("Reprendre")', { timeout: 20000 });
    await a.locator('.list .item button:has-text("À toi de jouer"), .list .item button:has-text("Reprendre")').first().click();
    await a.waitForSelector(".bst-arena", { timeout: 15000 });
    await a.waitForTimeout(1200);
    await shot(a, "duel-arene");
    const [ra, rb] = await Promise.all([playBattle(a, "duel-alice"), playBattle(b, "duel-bob")]);
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const elo = st.members.map((m) => `${m.username} ${m.elo}`).join(", ");
    const duel = st.battles.find((x) => x.baston && x.b === ids.bob);
    assert(duel, "le duel n'est pas dans l'historique de la base");
    const ecoB = (await get(b, `/api/economy/state?g=${gid}`)).body;
    return `Alice : ${ra.slice(0, 60)} · Bob : ${rb.slice(0, 60)} · classement : ${elo} · historique ${st.battles.length} · XP Bob ${ecoB.level.xp}`;
  });

  // --- 5. Échange -----------------------------------------------------------------------------------
  await step("Alice propose un échange direct à Bob (1 carte contre 1 carte + 10 jetons)", async () => {
    await tab(a, "QG");
    await a.click('.hq-nav button:has-text("Échanges")');
    await a.click('.item button:has-text("Proposer")');
    await a.waitForSelector('h2:has-text("Nouvel échange")');
    await a.locator('h3:has-text("Tu donnes") + .grid .tcard').first().click();
    await a.locator('h3:has-text("Tu demandes") + .grid .tcard').first().click();
    await a.locator('label:has-text("Et des jetons (tu en as") input').fill("10");
    await a.locator('label:has-text("Un petit mot") input').fill("Cadeau empoisonné");
    await shot(a, "echange-proposition");
    await a.click('button:has-text("Envoyer la proposition")');
    await a.waitForSelector('.toast:has-text("Proposition envoyée")', { timeout: 8000 });
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const t = st.trades.find((x) => x.status === "pending");
    assert(t, "pas d'échange en attente");
    ids.trade = t;
    return `donne ${t.give.length}, demande ${t.take.length}, ${t.coinsGive} jetons`;
  });
  await step("Bob : pastille QG, section Échanges, accepte l'échange", async () => {
    await b.reload();
    await b.waitForSelector("nav.tabs");
    await b.waitForTimeout(1500);
    const n = await badge(b, "QG");
    assert(n >= 1, `pastille QG attendue chez Bob, vue : ${n}`);
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Échanges")');
    await b.waitForSelector('button:has-text("Accepter")');
    await b.locator('button:has-text("Accepter")').first().scrollIntoViewIfNeeded();
    await shot(b, "echange-recu");
    await b.locator('button:has-text("Accepter")').first().click();
    await b.waitForSelector('.toast:has-text("Échange conclu")', { timeout: 8000 });
    const st = (await get(b, `/api/state?g=${gid}`)).body;
    const given = st.cards.find((c) => c.id === ids.trade.give[0]);
    const taken = st.cards.find((c) => c.id === ids.trade.take[0]);
    assert(given.ownerId === ids.bob && taken.ownerId === ids.alice, "les cartes n'ont pas changé de main");
    return `pastille ${n}, cartes échangées`;
  });
  await step("Marché : Bob met une carte en annonce, Alice la voit", async () => {
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Échanges")');
    await b.click('button:has-text("Mettre une carte en annonce")');
    await b.waitForSelector('.sheet .soc-picker-item .tcard');
    await b.locator(".sheet .soc-picker-item .tcard").first().click();
    await shot(b, "marche-annonce");
    await b.click('.sheet button[type="submit"]');
    await b.waitForSelector('.toast:has-text("annonce est en ligne")', { timeout: 8000 });
    const market = (await get(b, `/api/social/market?g=${gid}`)).body;
    ids.listing = market.listings.find((l) => l.sellerId === ids.bob);
    assert(ids.listing, "l'annonce de Bob n'est pas au marché");
    await a.reload();
    await a.waitForSelector("nav.tabs");
    await tab(a, "QG");
    await a.click('.hq-nav button:has-text("Échanges")');
    await a.waitForSelector('.soc-listing button:has-text("Faire une offre")');
    await a.locator(".soc-listing").first().scrollIntoViewIfNeeded();
    await shot(a, "marche-annonces");
    return `annonce de « ${ids.listing.card.nickname} » visible chez Alice`;
  });
  await step("Marché : Alice offre 15 jetons, Bob accepte, la carte et les jetons changent de main", async () => {
    const coins = async (page) => (await get(page, `/api/state?g=${gid}`)).body.member.coins;
    const level = async (page) => (await get(page, `/api/economy/state?g=${gid}`)).body.level.level;
    const [aliceBefore, bobBefore] = [await coins(a), await coins(b)];
    const [aliceLevel, bobLevel] = [await level(a), await level(b)];
    await a.locator('.soc-listing button:has-text("Faire une offre")').first().click();
    await a.waitForSelector('.sheet h2:has-text("Offre pour")');
    await a.locator('.sheet label:has-text("Jetons (tu en as") input').fill("15");
    await a.locator('.sheet label:has-text("Petit mot") input').fill("Quinze jetons et mon respect");
    await shot(a, "marche-offre");
    await a.click('.sheet button[type="submit"]');
    await a.waitForSelector('.toast:has-text("Offre envoyée")', { timeout: 8000 });
    await b.reload();
    await b.waitForSelector("nav.tabs");
    await b.waitForTimeout(1500);
    const n = await badge(b, "QG");
    assert(n >= 1, `pastille QG attendue chez Bob pour l'offre, vue : ${n}`);
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Échanges")');
    await b.waitForSelector('.soc-trade:has-text("offre sur ton annonce")');
    await b.locator('.soc-trade:has-text("offre sur ton annonce")').scrollIntoViewIfNeeded();
    await shot(b, "marche-offre-recue");
    await b.click('.soc-trade:has-text("offre sur ton annonce") button:has-text("Accepter")');
    await b.waitForSelector('.toast:has-text("Échange conclu")', { timeout: 8000 });
    const st = (await get(b, `/api/state?g=${gid}`)).body;
    const sold = st.cards.find((c) => c.id === ids.listing.cardId);
    assert(sold && sold.ownerId === ids.alice, "la carte de l'annonce n'est pas arrivée chez Alice");
    const deal = st.trades.find((t) => t.listingId === ids.listing.id);
    assert(deal && deal.status === "accepted" && deal.coinsGive === 15, `échange du marché : ${JSON.stringify(deal ?? null).slice(0, 160)}`);
    const [aliceAfter, bobAfter] = [await coins(a), st.member.coins];
    // Un échange rapporte de l'XP : si quelqu'un passe un niveau au passage, il touche aussi sa prime de niveau.
    const steady = (await level(a)) === aliceLevel && (await level(b)) === bobLevel;
    assert(steady ? aliceAfter === aliceBefore - 15 && bobAfter === bobBefore + 15 : aliceAfter >= aliceBefore - 15 && bobAfter >= bobBefore + 15, `jetons : Alice ${aliceBefore} -> ${aliceAfter}, Bob ${bobBefore} -> ${bobAfter}`);
    const left = (await get(b, `/api/social/market?g=${gid}`)).body.listings.filter((l) => l.id === ids.listing.id);
    assert(left.length === 0, "l'annonce est encore ouverte après la vente");
    return `pastille ${n}, Alice ${aliceBefore} -> ${aliceAfter} jetons, Bob ${bobBefore} -> ${bobAfter}, annonce fermée`;
  });

  // --- 6. Soirée --------------------------------------------------------------------------------------
  await step("Alice organise une soirée qui commence maintenant", async () => {
    await tab(a, "QG");
    await a.click('.hq-nav button:has-text("Soirées")');
    await a.click('button:has-text("Organiser")');
    await a.waitForSelector('.sheet h2:has-text("Organiser une soirée")');
    await a.fill('.sheet input[placeholder^="La crémaillère"]', "Apéro des Zinzins");
    await a.fill('.sheet input[placeholder^="Années 80"]', "Tout le monde en jaune");
    await shot(a, "soiree-creation");
    await a.click('.sheet button[type="submit"]');
    await a.waitForURL(/\/soiree\/[^/]+$/, { timeout: 15000 });
    await a.waitForSelector(".pty-page");
    await a.waitForTimeout(1200);
    await shot(a, "soiree-page");
    ids.party = a.url().split("/soiree/")[1];
    const t = await text(a.locator(".pty-page"));
    ids.partyCode = (t.match(/code\s*:?\s*([A-Z0-9]{5,8})/i) || [])[1];
    return `soirée ${ids.party}, ${t.slice(0, 120)}`;
  });
  await step("Bob voit la soirée dans l'onglet Quêtes et la rejoint", async () => {
    // Bob rouvre l'app (le résumé se rafraîchit à l'ouverture, au retour au premier plan, et en changeant d'écran).
    await b.goto(`${BASE}/?g=${gid}#quetes`);
    await b.reload();
    await b.waitForSelector(".tiles");
    await b.waitForTimeout(1500);
    const tile = await text(b.locator('.tile:has-text("Soirée")'));
    assert(/Soirée en cours/.test(tile), `tuile soirée : ${tile}`);
    await shot(b, "quetes-soiree");
    await b.click('.tile:has-text("Soirée en cours")');
    await b.waitForURL(/\/soiree\//, { timeout: 10000 });
    await b.waitForSelector(".pty-page");
    const join = b.locator('button:has-text("Rejoindre"), button:has-text("J\'y suis"), button:has-text("Je participe")');
    if (await join.count()) { await join.first().click(); await b.waitForTimeout(1200); }
    await shot(b, "soiree-bob");
    const t = await text(b.locator(".pty-page"));
    return t.slice(0, 140);
  });
  await step("Retour au jeu depuis la soirée : on retombe sur QG > Soirées du bon groupe", async () => {
    await a.click('a.pty-hero-link');
    await a.waitForSelector("nav.tabs", { timeout: 15000 });
    await a.waitForTimeout(800);
    const u = new URL(a.url());
    assert(u.searchParams.get("g") === gid && u.hash === "#qg/soirees", `adresse : ${u.pathname}${u.search}${u.hash}`);
    await a.waitForSelector(".soc-party.live");
    await shot(a, "qg-soirees");
    return u.search + u.hash;
  });

  // --- 7. Quêtes, progression, chasse ----------------------------------------------------------------------
  await step("Alice : onglet Quêtes, récompenses récupérées dans Progression", async () => {
    await tab(a, "Quêtes");
    await a.waitForSelector(".tiles");
    await a.waitForTimeout(1200);
    await shot(a, "quetes");
    const before = (await get(a, `/api/home?g=${gid}`)).body;
    const coinsBefore = (await get(a, `/api/state?g=${gid}`)).body.member.coins;
    await a.click('.tile:has-text("Progression")');
    await a.waitForSelector(".sheet .eco-hero");
    await a.waitForTimeout(600);
    await shot(a, "progression");
    let claimed = 0;
    for (let i = 0; i < 12; i++) {
      const btn = a.locator('.sheet button:has-text("Récupérer"):not([disabled])');
      if (!(await btn.count())) break;
      await btn.first().scrollIntoViewIfNeeded();
      await btn.first().click();
      claimed++;
      await a.waitForTimeout(700);
      if (i === 0) await shot(a, "progression-recompense");
    }
    await a.click(".sheet-close");
    await a.waitForTimeout(900);
    const after = (await get(a, `/api/home?g=${gid}`)).body;
    const coinsAfter = (await get(a, `/api/state?g=${gid}`)).body.member.coins;
    const ready0 = before.progression.questsReady + before.progression.seasonReady;
    const ready1 = after.progression.questsReady + after.progression.seasonReady;
    assert(claimed === 0 || coinsAfter > coinsBefore || after.progression.eclats > before.progression.eclats, "rien gagné en récupérant");
    return `à récupérer ${ready0} -> ${ready1}, ${claimed} récupérée(s), jetons ${coinsBefore} -> ${coinsAfter}, niveau ${after.progression.level}`;
  });
  await step("Alice : chasse (Potédex, alertes)", async () => {
    await tab(a, "Quêtes");
    await a.waitForSelector(".tiles");
    await a.click('.tile:has-text("Chasse")');
    await a.waitForSelector(".sheet");
    await a.waitForTimeout(900);
    await shot(a, "chasse-dex");
    const t = await text(a.locator(".sheet"));
    const alertes = a.locator('.sheet button:has-text("Alertes")');
    if (await alertes.count()) { await alertes.first().click(); await a.waitForTimeout(700); await shot(a, "chasse-alertes"); }
    const inbox = await text(a.locator(".sheet"));
    await a.click(".sheet-close");
    return `${t.slice(0, 80)} … alertes : ${inbox.slice(0, 200)}`;
  });
  await step("Alice réagit à une carte prise par Bob : la drôlerie est comptée, sauf pour un inconnu sans accord", async () => {
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const target = st.cards.find((c) => c.id === ids.bAsked);
    const silent = st.cards.find((c) => c.id === ids.bNotAsked);
    assert(target && silent, "les cartes de Bob ne sont plus dans l'album");
    await tab(a, "Collection");
    await a.click('button.chip:has-text("Album du groupe")');
    // Inconnu sans accord : pas de réactions proposées, et la route refuse aussi.
    await a.click(`.grid .tcard[data-card="${silent.id}"]`);
    await a.waitForSelector('.sheet:has-text("pas de votes sur cette carte")');
    assert((await a.locator('.sheet button[aria-label^="Réagir"]').count()) === 0, "des réactions sont proposées sur un inconnu sans accord");
    const refused = await post(a, "/api/engagement/vote", { groupId: gid, cardId: silent.id, emoji: "😂" });
    assert(refused.status === 400, `vote sur un inconnu sans accord : ${refused.status}`);
    await a.click(".sheet-close");
    await a.click(`.grid .tcard[data-card="${target.id}"]`);
    await a.waitForSelector('.sheet button[aria-label^="Réagir"]');
    const before = (await get(a, `/api/engagement/votes?g=${gid}&card=${target.id}`)).body;
    await a.locator('.sheet button[aria-label^="Réagir"]').first().scrollIntoViewIfNeeded();
    await a.locator('.sheet button[aria-label^="Réagir"]').first().click();
    await a.waitForSelector('.sheet button[aria-label^="Réagir"][aria-pressed="true"]', { timeout: 8000 });
    await shot(a, "vote-drolerie");
    const after = (await get(a, `/api/engagement/votes?g=${gid}&card=${target.id}`)).body;
    assert(after.mine && after.score > before.score, `vote non compté (${before.score} -> ${after.score})`);
    await a.click(".sheet-close");
    return `« ${target.nickname} » : ${before.score} -> ${after.score} pts de drôlerie`;
  });

  // --- 8. Vie privée : lien pour la personne photographiée, retrait, suppression ------------------------
  await step("Lien envoyé à un inconnu : il peut masquer ou supprimer, pas entrer dans le groupe", async () => {
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const mine = st.cards.find((c) => c.creatorId === ids.alice && c.ownerId === ids.alice && c.subjectKind === "inconnu");
    const link = await post(a, "/api/social/claims", { groupId: gid, cardId: mine.id });
    assert(link.status === 200 && link.body.token, `lien : ${link.status}`);
    const anon = await phone(browser);
    await anon.page.goto(`${BASE}/revendiquer/${link.body.token}`);
    await anon.page.waitForSelector(".soc-choices");
    await anon.page.waitForTimeout(800);
    await shot(anon.page, "lien-inconnu");
    const t = await text(anon.page.locator(".soc-choices"));
    assert(!/je la revendique/i.test(t), "un inconnu ne doit pas pouvoir revendiquer (rejoindre le groupe)");
    const tryClaim = await post(b, `/api/social/claims/${link.body.token}/claim`, {});
    assert(tryClaim.status === 403, `revendication d'une carte de rue : ${tryClaim.status}`);
    await anon.page.click('button:has-text("Supprimer ma carte")');
    await anon.page.click('button:has-text("Oui, tout effacer")');
    await anon.page.waitForSelector("text=C'est effacé", { timeout: 8000 });
    await shot(anon.page, "lien-efface");
    await anon.ctx.close();
    const after = (await get(a, `/api/state?g=${gid}`)).body;
    assert(!after.cards.some((c) => c.id === mine.id), "la carte existe encore");
    ids.deleted = mine.id;
    return `carte ${mine.id} supprimée par la personne, ${traces(mine.id)}`;
  });
  await step("Demande de retrait sans compte, puis clôture par l'admin dans QG > Réglages", async () => {
    const anon = await phone(browser);
    await anon.page.goto(`${BASE}/retrait`);
    await anon.page.waitForSelector("form");
    await shot(anon.page, "retrait");
    const fields = anon.page.locator("form textarea, form input:not([type=checkbox]):not([type=hidden])");
    const n = await fields.count();
    const answers = ["Homme au bonnet rouge, place du marché", "Samedi vers 18 h, marché de Wazemmes", "bonnet.rouge@example.com"];
    for (let i = 0; i < n; i++) await fields.nth(i).fill(answers[Math.min(i, answers.length - 1)]);
    const cb = anon.page.locator('form input[type="checkbox"]');
    for (let i = 0; i < (await cb.count()); i++) await cb.nth(i).check();
    await anon.page.click('form button[type="submit"], form button.btn');
    await anon.page.waitForTimeout(1500);
    await shot(anon.page, "retrait-envoye");
    await anon.ctx.close();
    await a.goto(`${BASE}/?g=${gid}#qg/reglages`);
    await a.waitForSelector('h2:has-text("Demandes de retrait")', { timeout: 10000 });
    await a.locator('h2:has-text("Demandes de retrait")').scrollIntoViewIfNeeded();
    await a.waitForTimeout(500);
    await shot(a, "retrait-admin");
    const closeBtn = a.locator('button:has-text("Clôturer")');
    assert(await closeBtn.count(), "aucune demande de retrait côté admin");
    await closeBtn.first().click();
    await a.waitForSelector('.toast:has-text("Demande clôturée")', { timeout: 8000 });
    return "demande reçue et clôturée";
  });
  await step("Alice supprime une de ses cartes depuis la fiche : plus aucune trace", async () => {
    await tab(a, "Collection");
    await a.waitForSelector(".grid .tcard");
    const st = (await get(a, `/api/state?g=${gid}`)).body;
    const mineCount = st.cards.filter((c) => c.ownerId === ids.alice).length;
    await a.locator(".grid .tcard").first().click();
    await a.waitForSelector(".sheet");
    await a.locator('.sheet button:has-text("Supprimer la carte"), .sheet button:has-text("retirer ma carte")').first().click();
    await a.click('.sheet button:has-text("Oui, supprimer")');
    await a.waitForSelector('.toast:has-text("Carte supprimée")', { timeout: 8000 });
    const after = (await get(a, `/api/state?g=${gid}`)).body;
    const gone = st.cards.filter((c) => !after.cards.some((x) => x.id === c.id)).map((c) => c.id);
    assert(gone.length === 1, `cartes disparues : ${gone.length}`);
    const teams = after.members.some((m) => m.team.includes(gone[0]));
    assert(!teams, "la carte est encore dans une équipe");
    return `${mineCount} -> ${after.cards.filter((c) => c.ownerId === ids.alice).length} cartes, ${traces(gone[0])}`;
  });

  // --- 9. Navigation ------------------------------------------------------------------------------------
  await step("Anciens liens : /social, #echanges, #groupe, ?hunt=1 retombent au bon endroit", async () => {
    await a.goto(`${BASE}/social?g=${gid}&tab=marche`);
    await a.waitForSelector("nav.tabs");
    await a.waitForTimeout(600);
    const u1 = new URL(a.url());
    assert(u1.hash === "#qg/echanges", `/social -> ${u1.pathname}${u1.search}${u1.hash}`);
    assert(await a.locator('.hq-nav button[aria-pressed="true"]:has-text("Échanges")').count(), "section Échanges non active");
    await a.goto(`${BASE}/#groupe`);
    await a.waitForSelector(".hq-hero");
    await a.goto(`${BASE}/?g=${gid}&hunt=1`);
    await a.waitForSelector('.sheet:has-text("CHASSE"), .sheet:has-text("Potédex")', { timeout: 8000 });
    const u2 = new URL(a.url());
    assert(!u2.searchParams.get("hunt"), "le paramètre hunt reste dans l'adresse");
    await a.click(".sheet-close");
    return "ok";
  });
  await step("Changer de groupe : « + Nouveau groupe » puis retour sans rien perdre", async () => {
    await a.selectOption('header select[aria-label="Groupe"]', "+");
    await a.waitForSelector('h3:has-text("Créer un groupe")');
    await shot(a, "nouveau-groupe");
    await a.click('button:has-text("Retour à mes groupes")');
    await a.waitForSelector("nav.tabs");
    const sel = await a.locator('header select[aria-label="Groupe"]').inputValue();
    assert(sel === gid, "on ne revient pas au groupe courant");
    return "ok";
  });
  await step("Bob : profil d'Alice depuis QG > Joueurs, puis retour", async () => {
    await b.goto(`${BASE}/?g=${gid}#qg/joueurs`);
    await b.waitForSelector(".hq-hero");
    await b.waitForSelector('a[href*="/social/profil/"]', { timeout: 10000 });
    await shot(b, "qg-joueurs");
    await b.locator(`a[href*="/social/profil/${ids.alice}"]`).first().click();
    await b.waitForURL(/\/social\/profil\//, { timeout: 10000 });
    await b.waitForSelector(".soc-main");
    await b.waitForTimeout(1000);
    await shot(b, "profil-alice");
    await b.click("a.soc-back");
    await b.waitForSelector(".hq-hero", { timeout: 15000 });
    const u = new URL(b.url());
    assert(u.hash === "#qg/joueurs", `retour : ${u.hash}`);
    return "ok";
  });
  await step("Écrans finaux : collection, fil, classements", async () => {
    await tab(b, "Collection");
    await b.waitForTimeout(800);
    await shot(b, "collection-bob");
    await tab(b, "QG");
    await b.click('.hq-nav button:has-text("Fil")');
    await b.waitForSelector(".soc-feed");
    await b.waitForTimeout(600);
    await shot(b, "qg-fil");
    await b.click('.hq-nav button:has-text("Classements")');
    await b.waitForTimeout(1200);
    await shot(b, "qg-classements");
    return "ok";
  });
} finally {
  // Refus attendus par le scénario (session absente à l'arrivée, revendication d'une carte de rue, vote sur un
  // inconnu sans accord). Les lignes « Failed to load resource » de la console doublonnent les lignes [http].
  const clean = (errs) => errs.filter((e) => !/Failed to load resource|\[http 401\] GET \/api\/me|\[http 403\] POST \/api\/social\/claims\/.*\/claim|\[http 400\] POST \/api\/engagement\/vote/.test(e));
  log("\nErreurs navigateur Alice :", JSON.stringify(clean(A.errors), null, 1));
  log("Erreurs navigateur Bob :", JSON.stringify(clean(B.errors), null, 1));
  const ok = results.filter((r) => r.ok).length;
  log(`\nBILAN : ${ok}/${results.length} étapes réussies${skipped.length ? `, ${skipped.length} sautée(s)` : ""} · captures d'écran dans ${SHOTS}`);
  for (const r of results.filter((x) => !x.ok)) log(`  ÉCHEC ${r.name} : ${r.note}`);
  if (ok < results.length || !results.length) process.exitCode = 1;
  await browser.close();
}
