/**
 * Jeu de données pour les tests : un petit groupe de quatre joueurs et seize cartes,
 * dont des inconnus (surnom inventé) et des joueurs du groupe pris en photo.
 */
import { RARITIES, TYPES, buildAbilities, buildCardStats, rng } from "../../../lib/game.ts";
import type { AbilityKind, Analysis, Card, RarityId } from "../../../lib/game.ts";

export const GID = "g-test";

export const MEMBERS = [
  { id: "u1", username: "Noé" },
  { id: "u2", username: "Camille" },
  { id: "u3", username: "Sacha" },
  { id: "u4", username: "Lou" },
];

const PEOPLE: { nickname: string; title: string; flavor: string; traits: string[]; subject?: string }[] = [
  { nickname: "Le Monsieur au Chapeau", title: "Baron du quai numéro deux", flavor: "Attend un train qui n'existe plus depuis 1998.", traits: ["chapeau de feutre", "journal plié", "regard de contrôleur"] },
  { nickname: "Juju", title: "Reine du karaoké approximatif", flavor: "Connaît toutes les paroles, sauf les bonnes.", traits: ["micro imaginaire", "veste à paillettes"], subject: "u2" },
  { nickname: "La Dame au Caddie", title: "Pilote de rayon surgelés", flavor: "Double par la droite, sans clignotant ni remords.", traits: ["caddie plein", "liste froissée"] },
  { nickname: "Max", title: "Stratège du dernier métro", flavor: "A un plan pour rentrer. Le plan a quarante minutes de retard.", traits: ["sac à dos", "écouteurs emmêlés"], subject: "u3" },
  { nickname: "Capitaine Trottinette", title: "Fléau des pistes cyclables", flavor: "Freine avec les pieds et avec l'espoir.", traits: ["casque fluo", "trottinette", "gants de ski"] },
  { nickname: "Sam", title: "Ministre de la sieste", flavor: "S'endort debout, se réveille vexé.", traits: ["plaid", "tasse vide"], subject: "u4" },
  { nickname: "Le Poète du Kebab", title: "Sauce blanche, âme noire", flavor: "Récite des vers en attendant ses frites.", traits: ["barquette", "serviette en papier"] },
  { nickname: "Mamie Turbo", title: "Sprinteuse du marché", flavor: "Personne ne lui a jamais pris la dernière baguette.", traits: ["cabas à roulettes", "foulard"] },
  { nickname: "DJ Parking", title: "Résident du niveau moins deux", flavor: "Mixe pour trois voitures et un pigeon.", traits: ["enceinte portable", "lunettes de soleil"] },
  { nickname: "Noé", title: "Photographe en fuite", flavor: "Prend tout le monde en photo et disparaît au moment de payer.", traits: ["téléphone levé", "sourire coupable"], subject: "u1" },
  { nickname: "L'Homme-Sandwich", title: "Publicité vivante et résignée", flavor: "Porte un panneau et le poids de ses choix.", traits: ["panneau recto verso", "parapluie cassé"] },
  { nickname: "Princesse Vélib", title: "Souveraine du vélo en libre chute", flavor: "Rend toujours le vélo, jamais au bon endroit.", traits: ["panier", "sonnette"] },
];

const KINDS: AbilityKind[] = ["frappe", "zone", "soin", "boost", "bouclier", "drain", "etourdir"];

export function makeCard(i: number, over: Partial<Card> = {}): Card {
  const rand = rng(1000 + i * 31);
  const person = PEOPLE[i % PEOPLE.length];
  // Répartition volontairement variée : plusieurs raretés, tous les types.
  const rarity: RarityId = RARITIES[[0, 0, 1, 2, 0, 1, 3, 0, 2, 1, 4, 0, 5, 1, 0, 2][i % 16]].id;
  const analysis: Analysis = {
    title: person.title,
    type: TYPES[i % TYPES.length],
    aura: 5,
    bias: { pv: 2 + rand() * 8, atk: 2 + rand() * 8, def: 2 + rand() * 8, vit: 2 + rand() * 8 },
    abilities: [
      { name: "Coup d'épaule", description: "", kind: "frappe" },
      { name: "Grand numéro", description: "", kind: KINDS[i % KINDS.length] },
    ],
    flavor: person.flavor,
    traits: person.traits,
  };
  const owner = MEMBERS[i % MEMBERS.length].id;
  return {
    id: `c${i}`,
    groupId: GID,
    ownerId: owner,
    creatorId: MEMBERS[(i + 1) % MEMBERS.length].id,
    subjectUserId: person.subject ?? null,
    nickname: person.nickname,
    title: person.title,
    type: analysis.type,
    rarity,
    holo: i % 7 === 3,
    stats: buildCardStats(analysis, rarity, rand),
    abilities: buildAbilities(analysis, rarity),
    flavor: person.flavor,
    traits: person.traits,
    serial: i + 1,
    xp: (i % 5) * 60,
    wins: 0,
    losses: 0,
    photo: `photos/${GID}/c${i}.jpg`,
    aiSource: "secours",
    createdAt: 1_760_000_000_000 + i * 3_600_000,
    ...over,
  };
}

export const sampleCards = (n = 16): Card[] => Array.from({ length: n }, (_, i) => makeCard(i));

/** Horloge manuelle pour les tests du serveur. */
export function fakeClock(start = Date.UTC(2026, 11, 16, 20, 0, 0)) {
  let now = start;
  return {
    now: () => now,
    advance: (ms: number) => {
      now += ms;
      return now;
    },
    set: (ms: number) => {
      now = ms;
    },
  };
}
