import type { Rarity } from "./types";

export const RARITY_ORDER: Rarity[] = ["commune", "peu-commune", "rare", "epique", "legendaire", "mythique"];

export interface RaritySpec {
  /** Nom affiché. Le fil rouge : la notoriété de quelqu'un en soirée. */
  label: string;
  /** Matière de la carte. */
  material: string;
  /** Couleur principale : aura, particules, libellé. */
  color: string;
  /** Palette des particules de révélation. */
  sparks: string[];
  /** Photo pleine carte. */
  fullArt: boolean;
}

export const RARITY: Record<Rarity, RaritySpec> = {
  commune: {
    label: "Quidam",
    material: "Papier mat, encre noire",
    color: "#d8d0bf",
    sparks: ["#f4efe6", "#d8d0bf", "#9a9384"],
    fullArt: false,
  },
  "peu-commune": {
    label: "Habitué",
    material: "Carton teinté, vernis satiné",
    color: "#5fe0a2",
    sparks: ["#5fe0a2", "#c9ffdf", "#1fae6c"],
    fullArt: false,
  },
  rare: {
    label: "Tête d'affiche",
    material: "Argent brossé, photo irisée",
    color: "#6cc0ff",
    sparks: ["#6cc0ff", "#d6ecff", "#ffffff", "#2a6fff"],
    fullArt: false,
  },
  epique: {
    label: "Icône",
    material: "Métal teinté, foil pailleté",
    color: "#c770ff",
    sparks: ["#c770ff", "#ff6ad5", "#f3d9ff", "#7a4bff"],
    fullArt: false,
  },
  legendaire: {
    label: "Légende",
    material: "Or, pleine carte, rayons",
    color: "#ffc53d",
    sparks: ["#ffc53d", "#fff1b8", "#ff9a1f", "#ffffff"],
    fullArt: true,
  },
  mythique: {
    label: "Mythe",
    material: "Noir prismatique, parallaxe",
    color: "#ff5fa8",
    sparks: ["#ff5fa8", "#ffd84d", "#5fffc2", "#59b4ff", "#c770ff", "#ffffff"],
    fullArt: true,
  },
};

export const rarityRank = (r: Rarity) => Math.max(0, RARITY_ORDER.indexOf(r));
