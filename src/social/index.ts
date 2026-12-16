/**
 * Point d'entrée du module social pour le reste de l'app.
 *
 * Crochets à brancher dans la route de capture de la base :
 *   await assertCaptureAllowed(socialCtx(), subjectUserId, user.id)   // avant l'analyse IA
 *   await afterCapture(socialCtx(), card)                              // après l'enregistrement
 * et dans « GET state » :
 *   cards = await visibleCards(socialCtx(), gid, user.id, cards)
 */
export { afterCapture, assertCaptureAllowed, visibleCards } from "./privacy";
export { socialCtx } from "./server";
export type * from "./types";
