/**
 * Couche d'engagement de People Collection : Potédex, avis de recherche, primes, drôlerie,
 * séries de chasse, rafales, notifications (boîte + push) et récap de soirée.
 * Voir README.md.
 */
import { EngagementService } from "./service";

let instance: EngagementService | null = null;
export const engagement = () => (instance ??= new EngagementService());

export { EngagementService, EngagementError, notify } from "./service";
export { ENGAGEMENT } from "./config";
export { setEconomyHook } from "./bridges";
