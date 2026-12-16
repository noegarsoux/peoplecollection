/**
 * Seul point de contact avec le moteur de combat.
 * Les cotes, la résolution des paris, l'Arène, les tournois et les rediffusions passent tous par ici :
 * le jour où le moteur de `src/battle` remplace `simulateBattle`, c'est ce fichier qu'on change.
 */
import { simulateBattle } from "../../../lib/game.ts";
import type { BattleResult } from "../../../lib/game.ts";
import type { FighterCard } from "../types.ts";

export type FightEngine = (teamA: FighterCard[], teamB: FighterCard[], seed: number) => BattleResult;

export const fight: FightEngine = (teamA, teamB, seed) => simulateBattle(teamA, teamB, seed);

export type { BattleResult };
