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
 * Les raretés vont de 200 à 380 points de stats. En combat on resserre cet écart
 * (exposant 0,6) : une Mythique reste nettement plus forte qu'une Commune, mais un bon
 * choix de type et de capacités peut renverser le match.
 */
export const RARITY_COMPRESSION = 0.6;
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
