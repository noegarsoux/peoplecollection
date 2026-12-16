import assert from "node:assert/strict";
import { test } from "node:test";
import { isClean, lintText, tidy } from "../safety.ts";

const BLOCKED = [
  "Le Gros Bras",
  "Maigre comme un clou",
  "Trop moche pour perdre",
  "Beau gosse de la soirée",
  "Sa peau brille",
  "Le Vieux Sage",
  "La Mamie du groupe",
  "Du haut de ses 40 ans",
  "Complètement bourré",
  "Bourrée mais digne",
  "Le Chauve Souriant",
  "Un vrai connard",
  "Trop sexy",
  "Handicapé du dancefloor",
  "Charme asiatique",
  "Le Nain de jardin",
  "Débile mais heureux",
  "Muscles saillants",
  "L'ado du fond",
];

const ALLOWED = [
  "Légende du Canapé",
  "Lancer de Chips",
  "Une bière blonde à la main",
  "Chemise à fleurs légendaire",
  "Lunettes noires en pleine nuit",
  "Ne rate jamais un refrain",
  "Menace du Karaoké",
  "Capitaine Paillettes",
  "On raconte que le barbecue obéit au doigt et à l'œil.",
  "Bonnet rouge vissé sur la tête",
  "Un verre à la main, le regard vers la piste",
  "Sandwich au thon en renfort",
  "Maître du concours de grimaces",
  "Rien ne traverse les carreaux.",
  "Console de jeu en main",
  "Contre toute attente, ça marche",
  "Les réveils avant midi",
];

test("le filtre bloque les jugements sur le physique, l'âge, l'origine, l'état et les insultes", () => {
  for (const t of BLOCKED) assert.ok(lintText(t).length > 0, `devrait être bloqué : ${t}`);
});

test("le filtre laisse passer l'humour sur la tenue, les objets et le décor", () => {
  for (const t of ALLOWED) assert.deepEqual(lintText(t), [], `ne devrait pas être bloqué : ${t}`);
});

test("le filtre ignore la casse et les accents", () => {
  assert.ok(!isClean("OBÈSE"));
  assert.ok(!isClean("Débile"));
});

test("tidy nettoie et coupe sur un mot", () => {
  assert.equal(tidy("  « Salut »\n", 40), "Salut");
  assert.equal(tidy("voir https://exemple.fr/x ici", 40), "voir ici");
  const cut = tidy("un deux trois quatre cinq six sept huit", 20);
  assert.ok(cut.length <= 21 && cut.endsWith("…"), cut);
});
