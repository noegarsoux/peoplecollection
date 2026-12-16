/**
 * L'Arrière-salle : mini-jeux, paris et tournois avec les cartes du groupe.
 * Voir README.md pour les règles, les routes, les clés Redis et le branchement avec les autres modules.
 */
import { RedisStore } from "./redis-store.ts";
import { createService } from "./service/index.ts";
import type { Service } from "./service/index.ts";

let instance: Service | null = null;

/** Service branché sur la base Upstash du jeu. */
export function minigames(): Service {
  instance ??= createService({ store: new RedisStore(), cacheMs: 4000 });
  return instance;
}

export { setEconomyHook, setNotifyHook } from "./bridges.ts";
export type { MinigameEvent } from "./bridges.ts";
export { GameError } from "./errors.ts";
export { purgeGroup } from "./redis-store.ts";
export { MINIGAMES } from "./config.ts";
