import { type Ability, type Card, levelFromXp, scaledStats } from '../../lib/game';
import type { BattleCardInput } from './types';

/** Le minimum dont le moteur a besoin d'une carte du jeu (vraie carte ou bot). */
export type CardLike = Pick<Card, 'id' | 'nickname' | 'title' | 'type' | 'stats' | 'xp' | 'holo'> & {
  rarity?: Card['rarity'];
  abilities?: Ability[];
  /** URL affichable de la photo (côté client : ClientCard.photo). */
  photo?: string | null;
  partyId?: string;
};

/**
 * Exposant appliqué à l'écart de budget entre raretés (1 = aucun resserrement).
 * Les budgets de lib/game.ts sont déjà resserrés (200 à 252 points) : on les prend tels quels.
 * Mesuré avec `npm run sim:battle` : un cran de rareté d'écart donne 55 à 64 % de victoires,
 * Mythe contre Quidam 83 %. Avec l'ancien exposant 0,6 la rareté ne comptait presque plus (50 à 55 %).
 * À rebaisser seulement si les budgets de RARITIES sont un jour rélargis.
 */
export const RARITY_COMPRESSION = 1;
const REFERENCE_BUDGET = 230;

export function toBattleCard(card: CardLike): BattleCardInput {
  const s = scaledStats(card);
  const total = Math.max(1, s.pv + s.atk + s.def + s.vit);
  const k = Math.pow(total / REFERENCE_BUDGET, RARITY_COMPRESSION) * (REFERENCE_BUDGET / total);
  const photo = card.photo && card.photo !== 'hidden' ? card.photo : undefined;
  const [base, special] = card.abilities ?? [];
  return {
    id: card.id,
    name: card.nickname || card.title,
    imageUrl: photo,
    type: card.type,
    rarity: card.rarity ?? 'commune',
    holo: !!card.holo,
    level: levelFromXp(card.xp),
    stats: { hp: Math.round(s.pv * k * 3), atk: s.atk * k, def: s.def * k, spd: s.vit * k },
    baseName: base?.name,
    signature: special ? { name: special.name, kind: special.kind } : undefined,
    partyId: card.partyId,
  };
}
