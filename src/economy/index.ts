/**
 * Économie & progression de People Collection.
 *
 * Point d'entrée côté serveur : `economy()` renvoie le service branché sur Redis.
 * Voir README.md pour l'intégration dans les routes de la base.
 */
import { RedisEconomyStore } from './redis-store';
import { EconomyService } from './service';

let instance: EconomyService | null = null;
export function economy(): EconomyService {
  return (instance ??= new EconomyService(new RedisEconomyStore()));
}

export { EconomyService } from './service';
export { EconomyError, personKeyOf } from './engine';
export { ECONOMY } from './config';
export type { EconomyView } from './view';
export type * from './types';
