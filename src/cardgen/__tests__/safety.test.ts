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
  "Le Chauve Souriant",
  "Un vrai connard",
  "Trop sexy",
  "Handicapé du dancefloor",
  "Charme asiatique",
  "Le Nain de jardin",
  "Débile mais heureux",
  "Muscles saillants",
  "L'ado du fond",
  "Un vrai junkie du buffet",
  "Envie de suicide collectif",
  "Pauvre type",
  "Vraiment laide ce soir",
  "Un visage hideux",
  "Double menton en embuscade",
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
  "Complètement bourré dès 21 h",
  "Cause Probable de l'Incendie",
  "Dernière photo connue avant le karaoké.",
  "Idée de Merde Géniale",
  "Trop con pour reculer, trop fier pour tomber",
  "Sera cité dans le constat d'assurance.",
  "La chemise a fait plus de victimes que la tequila.",
  "Enterrez-moi ici.",
  "Chemise hideuse, assumée jusqu'au bout",
  "Coupe de cheveux validée par personne",
  "Le pull le plus moche de la décennie",
  "Cernes de quelqu'un qui a vu le fond du saladier de punch",
  "Selfie raté, dignité aussi",
  "Moustache de dealer de trottinettes",
];

test("le filtre bloque les jugements sur le physique, l'âge, l'origine, et les lignes rouges", () => {
  for (const t of BLOCKED) assert.ok(lintText(t).length > 0, `devrait être bloqué : ${t}`);
});

test("le filtre laisse passer l'humour noir sur la tenue, le comportement et la soirée", () => {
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
