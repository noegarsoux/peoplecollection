/**
 * Les cartes du groupe vues par les mini-jeux : lesquelles ont le droit d'y figurer,
 * quelle valeur on compare, qui est la personne derrière une carte.
 */
import { cardPower, rarityIndex, scaledStats } from "../../../lib/game.ts";
import type { Card, FighterCard, PublicCard, StatId } from "../types.ts";

export const STAT_IDS: readonly StatId[] = ["pv", "atk", "def", "vit", "power"];
/** Les quatre stats imprimées sur la carte (sans la puissance, qui est un calcul). */
export const CARD_STATS: readonly StatId[] = ["pv", "atk", "def", "vit"];

export const STAT_LABEL: Record<StatId, string> = { pv: "PV", atk: "ATQ", def: "DEF", vit: "VIT", power: "Puissance" };
export const STAT_NAME: Record<StatId, string> = {
  pv: "les points de vie",
  atk: "l'attaque",
  def: "la défense",
  vit: "la vitesse",
  power: "la puissance",
};

/** Pour les phrases : « plus ou moins d'ATQ », « le plus de PV ». */
export const STAT_OF: Record<StatId, string> = { pv: "de PV", atk: "d'ATQ", def: "de DEF", vit: "de VIT", power: "de puissance" };
/** Pour les consignes : « tape quand l'ATQ dépasse 80 ». */
export const STAT_OVER: Record<StatId, string> = { pv: "les PV dépassent", atk: "l'ATQ dépasse", def: "la DEF dépasse", vit: "la VIT dépasse", power: "la puissance dépasse" };

type StatSource = Pick<Card, "stats" | "xp" | "holo">;

/** Valeur affichée d'une stat, niveau et holo compris. Les PV sont ceux du combat (×3), comme sur la carte. */
export function statValue(card: StatSource, stat: StatId): number {
  if (stat === "power") return cardPower(card);
  const s = scaledStats(card);
  return stat === "pv" ? s.pv * 3 : s[stat];
}

export function bestStat(card: StatSource): StatId {
  const s = scaledStats(card);
  // À l'échelle des stats brutes : les PV ne sont pas avantagés par leur ×3 d'affichage.
  return ([...CARD_STATS] as ("pv" | "atk" | "def" | "vit")[]).sort((a, b) => s[b] - s[a])[0];
}

/**
 * Identifie la personne derrière une carte : le joueur désigné à la capture, sinon le surnom.
 * Même règle que `personKeyOf` du module économie.
 */
export function personKeyOf(card: { subjectUserId?: string | null; nickname: string }): string {
  if (card.subjectUserId) return `u:${card.subjectUserId}`;
  return `n:${card.nickname.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}

export type PoolFilter = {
  /** Cartes à ne pas montrer (par exemple en attente d'accord de la personne photographiée). */
  hiddenIds?: ReadonlySet<string>;
  /** Joueurs qui ne veulent pas voir leurs cartes dans les mini-jeux. */
  optedOut?: ReadonlySet<string>;
};

/** Cartes qui ont le droit d'apparaître dans un mini-jeu. */
export function eligibleCards(cards: readonly Card[], filter: PoolFilter = {}): Card[] {
  return cards.filter(
    (c) =>
      !c.reported &&
      !filter.hiddenIds?.has(c.id) &&
      !(c.subjectUserId && filter.optedOut?.has(c.subjectUserId)),
  );
}

export function countPeople(cards: readonly Card[]): number {
  return new Set(cards.map(personKeyOf)).size;
}

export function toFighter(card: Card): FighterCard {
  return {
    id: card.id,
    sourceId: card.id,
    nickname: card.nickname,
    title: card.title,
    type: card.type,
    rarity: card.rarity,
    holo: card.holo,
    stats: { ...card.stats },
    xp: card.xp,
    abilities: card.abilities.map((a) => ({ ...a })),
  };
}

/** Trois meilleures cartes d'une liste, par puissance. */
export function strongest<T extends StatSource>(cards: readonly T[], n = 3): T[] {
  return [...cards].sort((a, b) => cardPower(b) - cardPower(a)).slice(0, n);
}

export const teamPower = (cards: readonly StatSource[]) => cards.reduce((sum, c) => sum + cardPower(c), 0);

/** Carte envoyée au navigateur : la photo passe par la route privée de la base. */
export function toPublicCard(card: Card, gid: string): PublicCard {
  return { ...card, photo: card.photo ? `/api/photo/${card.id}?g=${encodeURIComponent(gid)}` : null };
}

export { rarityIndex };
