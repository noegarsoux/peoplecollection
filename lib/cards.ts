/**
 * Suppression d'une carte, au même endroit pour tout le jeu.
 *
 * Une carte laisse des traces dans plusieurs modules : photo, équipes, échanges en attente,
 * annonces du marché, événements du fil, lien de revendication, édition limitée de soirée,
 * accord en attente (social), puis Potédex, votes et classements de drôlerie (chasse, via le
 * crochet `cardPurged` branché dans lib/wiring.ts). Base, économie et social passent tous par ici,
 * pour qu'une carte retirée disparaisse vraiment partout.
 */
import type { Card } from "./game";
import { purgeCard, socialCtx } from "@/src/social";

export async function removeCard(gid: string, card: Card) {
  await purgeCard(socialCtx(), gid, card);
}
