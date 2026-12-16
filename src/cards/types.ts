/**
 * Contrat d'affichage d'une carte, découplé du modèle du jeu.
 * `adapter.ts` convertit une `Card` de `lib/game.ts` en `CardView`.
 */
export type Rarity = "commune" | "peu-commune" | "rare" | "epique" | "legendaire" | "mythique";

export interface CardStat {
  key: string;
  /** Libellé court : ATQ, DEF, VIT. */
  label: string;
  value: number;
  /** Valeur max de la jauge. */
  max: number;
}

export interface CardAbility {
  name: string;
  /** Famille de la capacité, ex. "Frappe", "Soin". */
  tag?: string;
  /** Temps de recharge en tours. 0 : attaque de base. */
  cooldown?: number;
  text?: string;
}

export interface CardTypeView {
  label: string;
  /** Couleur CSS du type. Toutes les nuances de la carte en sont dérivées. */
  color: string;
  /** Nom d'un glyphe de `glyphs.tsx`. Si absent, dérivé du libellé. */
  glyph?: string;
}

export interface CardView {
  id: string;
  name: string;
  /** Titre inventé par l'IA, affiché en italique. */
  epithet?: string;
  /** null : pas de photo. */
  photoUrl: string | null;
  /** Photo signalée, masquée en attendant l'admin. */
  photoHidden?: boolean;
  rarity: Rarity;
  /** Version holographique : foil prismatique sur toute la carte. */
  holo?: boolean;
  type: CardTypeView;
  hp: number;
  level?: number;
  stats: CardStat[];
  abilities: CardAbility[];
  flavor?: string;
  serial?: number;
}
