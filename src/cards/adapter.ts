import { type Card, KIND_LABEL, TYPE_INFO, levelFromXp, scaledStats } from "@/lib/game";
import type { CardView } from "./types";

type GameCard = Pick<
  Card,
  "id" | "nickname" | "title" | "type" | "rarity" | "holo" | "stats" | "xp" | "abilities" | "flavor" | "serial"
> & {
  photo?: string | null;
  /** Réplique de combat, ajoutée par la génération IA. Absente des anciennes cartes. */
  quote?: string;
};

/** Convertit une carte du jeu en vue d'affichage. Les stats affichées sont celles du niveau actuel. */
export function toCardView(card: GameCard): CardView {
  const s = scaledStats(card);
  const hidden = card.photo === "hidden";
  return {
    id: card.id,
    name: card.nickname,
    epithet: card.title,
    photoUrl: card.photo && !hidden ? card.photo : null,
    photoHidden: hidden,
    rarity: card.rarity,
    holo: card.holo,
    type: { label: card.type, color: TYPE_INFO[card.type]?.color ?? "#888" },
    hp: s.pv * 3,
    level: levelFromXp(card.xp),
    stats: [
      { key: "atk", label: "ATQ", value: s.atk, max: 200 },
      { key: "def", label: "DEF", value: s.def, max: 200 },
      { key: "vit", label: "VIT", value: s.vit, max: 200 },
    ],
    abilities: (card.abilities ?? []).map((a) => ({
      name: a.name,
      tag: KIND_LABEL[a.kind],
      cooldown: a.cost,
      text: a.description,
    })),
    // La réplique, quand elle existe, parle mieux que la description : c'est elle qu'on cite sur la carte.
    flavor: card.quote || card.flavor,
    serial: card.serial,
  };
}
