/**
 * Les deux cartes de l'entraînement. Elles n'existent que dans le navigateur :
 * rien n'est envoyé au serveur, rien n'entre dans la collection.
 */
import { RARITIES, type Card } from "../../../lib/game.ts";
import { photoOf } from "./art.ts";
import { CARTES_TUTO } from "../jetable/lines.ts";

export type TutoCard = Card & { photo: string | null };

const base = {
  groupId: "tuto",
  ownerId: "tuto",
  creatorId: "tuto",
  holo: false,
  traits: [],
  xp: 0,
  wins: 0,
  losses: 0,
  aiSource: "secours" as const,
  createdAt: 0,
};

export function tutoCards(): { figurant: TutoCard; livreur: TutoCard } {
  return {
    figurant: {
      ...base,
      id: "tuto-figurant",
      nickname: CARTES_TUTO.figurant.nickname,
      title: CARTES_TUTO.figurant.title,
      flavor: CARTES_TUTO.figurant.flavor,
      type: "Chill",
      rarity: "commune",
      stats: { pv: 58, atk: 41, def: 62, vit: 39 },
      abilities: [
        { name: "Passer Inaperçu", description: "Personne ne l'a vu arriver. Personne ne le verra repartir.", kind: "frappe", power: 1, cost: 0 },
        { name: "Baguette Tradition", description: "Pas trop cuite. Il insiste.", kind: "soin", power: 1, cost: 3 },
      ],
      serial: 1,
      photo: photoOf("figurant"),
    },
    livreur: {
      ...base,
      id: "tuto-livreur",
      nickname: CARTES_TUTO.livreur.nickname,
      title: CARTES_TUTO.livreur.title,
      flavor: CARTES_TUTO.livreur.flavor,
      type: "Chaos",
      rarity: "epique",
      stats: { pv: 64, atk: 88, def: 47, vit: 93 },
      abilities: [
        { name: "Sens Interdit", description: "Le code de la route est une suggestion.", kind: "frappe", power: 1.1, cost: 0 },
        { name: "Pizza Froide", description: "Livrée en neuf minutes. Mangeable en zéro.", kind: "etourdir", power: 1.2, cost: 3 },
      ],
      serial: 2,
      photo: photoOf("livreur"),
    },
  };
}

/** Part des cartes d'une rareté, en pourcentage arrondi, lue dans les règles du jeu. */
export function rarityPercent(id: string): number {
  const total = RARITIES.reduce((s, r) => s + r.weight, 0);
  const r = RARITIES.find((x) => x.id === id);
  if (!r || !total) return 0;
  const pct = (r.weight / total) * 100;
  return pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
}
