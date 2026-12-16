/**
 * Les noms de rareté, lus à la source (lib/game.ts). Le module ne les écrit jamais en dur :
 * si le jeu les renomme, Jetable suit tout seul.
 */
import { RARITIES } from "../../lib/game.ts";

const clamp = (rank: number) => Math.max(0, Math.min(RARITIES.length - 1, Math.round(rank) || 0));

/** Nom affiché d'une rareté, par rang (0 : la plus courante). */
export const rarityLabel = (rank: number): string => RARITIES[clamp(rank)].label;

/** Les variables à passer à `fill()` pour une réplique qui parle d'une rareté. */
export function rarityVars(rank: number): Record<string, string> {
  const vars: Record<string, string> = { r: rarityLabel(rank) };
  RARITIES.forEach((x, i) => (vars[`r${i}`] = x.label));
  return vars;
}
