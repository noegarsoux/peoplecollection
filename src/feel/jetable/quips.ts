/**
 * Quand Jetable parle, et pour dire quoi. Pur : pas de DOM, pas d'horloge cachée.
 *
 * Trois idées :
 *  1. Il ne se répète pas : dans chaque famille de répliques, on prend celle qu'il a dite il y a le plus longtemps.
 *  2. Il ne saoule pas : chaque famille a un délai, et les remarques d'ambiance respectent un silence général.
 *  3. Certaines choses passent avant tout (le résultat d'une capture) et coupent ce qu'il était en train de dire.
 */
import type { FeelEvent } from "../bus.ts";
import { rarityVars } from "../rarity.ts";
import { ATTENTE, CAPTURE, COACH, COMBAT, DIVERS, ECHEC, PREMIERE, fill, type Line } from "./lines.ts";

/** 2 : coupe tout. 1 : attend son tour. 0 : ambiance, se tait au moindre doute. */
export type Priority = 0 | 1 | 2;

export interface Quip {
  /** Identifiant de la réplique, pour la mémoire : famille#numéro. */
  id: string;
  family: string;
  line: Line;
  priority: Priority;
}

export interface QuipEnv {
  now: number;
  /** Heure locale, de 0 à 23. */
  hour: number;
  /** Mémoire : identifiant de réplique ou de famille → date de la dernière fois (ms). */
  said: Record<string, number>;
  rnd: () => number;
  /** Le joueur n'a jamais vu le prologue (compte créé avant, ou autre appareil). */
  newcomer?: boolean;
  /** Pellicule pleine. */
  filmsFull?: boolean;
  /** Toute première visite : « te revoilà » n'aurait aucun sens. */
  firstSession?: boolean;
}

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Délai minimal entre deux répliques d'une même famille. */
export const FAMILY_COOLDOWN: Record<string, number> = {
  daily: 12 * HOUR,
  "trade.accept": 5 * MIN,
  "trade.propose": 30 * MIN,
  delete: 3 * MIN,
  train: 30 * MIN,
  group: 0,
  riche: 6 * HOUR,
  offline: 2 * MIN,
  online: 2 * MIN,
  plein: 6 * HOUR,
  retour: 3 * HOUR,
  nuit: 12 * HOUR,
  bonjour: 365 * 24 * HOUR,
  sansgroupe: 20 * MIN,
  touche: 0,
};

/** Silence minimal avant une remarque d'ambiance (priorité 0). */
export const AMBIENT_GAP = 25_000;

/** Choisit dans une famille la réplique la moins récente. Égalité : au hasard. */
export function pick(family: string, pool: readonly Line[], env: QuipEnv, priority: Priority): Quip | null {
  if (!pool.length) return null;
  const cooldown = FAMILY_COOLDOWN[family] ?? 0;
  const last = env.said[family] ?? 0;
  if (cooldown && last && env.now - last < cooldown) return null;
  let best: number[] = [];
  let oldest = Infinity;
  pool.forEach((_, i) => {
    const at = env.said[`${family}#${i}`] ?? 0;
    if (at < oldest) {
      oldest = at;
      best = [i];
    } else if (at === oldest) best.push(i);
  });
  const i = best[Math.min(best.length - 1, Math.floor(env.rnd() * best.length))];
  return { id: `${family}#${i}`, family, line: pool[i], priority };
}

/** Note qu'une réplique vient d'être dite. Retourne la nouvelle mémoire (l'ancienne n'est pas modifiée). */
export function remember(said: Record<string, number>, quip: Quip, now: number): Record<string, number> {
  const next = { ...said, [quip.id]: now, [quip.family]: now };
  // La mémoire ne grossit pas sans fin : au-delà de 150 entrées, on oublie les plus vieilles.
  const keys = Object.keys(next);
  if (keys.length <= 150) return next;
  keys.sort((a, b) => next[a] - next[b]);
  for (const k of keys.slice(0, keys.length - 150)) delete next[k];
  return next;
}

/** La réplique d'attente numéro `n` pendant le développement d'une carte. */
export function waitingLine(n: number): Line {
  return ATTENTE[((n % ATTENTE.length) + ATTENTE.length) % ATTENTE.length];
}

/** Ce que Jetable a à dire sur un événement du jeu. `null` : rien. */
export function decide(e: FeelEvent, env: QuipEnv): Quip | null {
  switch (e.type) {
    case "capture.ok": {
      if (e.first) return { id: "premiere#0", family: "premiere", line: PREMIERE, priority: 2 };
      const rank = Math.max(0, Math.min(CAPTURE.length - 1, e.card.rank));
      const quip = pick(`capture.${rank}`, CAPTURE[rank], env, 2);
      // Le nom de la rareté vient des règles du jeu, pas de nos textes.
      return quip && { ...quip, line: { ...quip.line, text: fill(quip.line.text, rarityVars(rank)) } };
    }
    case "capture.fail":
      return pick(`echec.${e.reason}`, ECHEC[e.reason], env, 2);
    case "battle.end":
      if (e.won === null) return null;
      return pick(e.won ? "combat.gagne" : "combat.perdu", e.won ? COMBAT.gagne : COMBAT.perdu, env, 1);
    case "daily.ok":
      return pick("daily", DIVERS.daily, env, 1);
    case "trade":
      if (e.action === "accept") return pick("trade.accept", DIVERS.tradeAccept, env, 1);
      if (e.action === "propose") return pick("trade.propose", DIVERS.tradePropose, env, 0);
      return null;
    case "card":
      if (e.action === "delete") return pick("delete", DIVERS.delete, env, 1);
      if (e.action === "train") return pick("train", DIVERS.train, env, 0);
      return null;
    case "group":
      return pick("group", DIVERS.group, env, 1);
    case "coins":
      return e.delta >= 100 ? pick("riche", DIVERS.riche, env, 0) : null;
    case "net":
      if (!e.online) return pick("offline", DIVERS.offline, env, 1);
      // « Le réseau est revenu » n'a de sens que s'il a commenté la coupure.
      return env.said.offline && env.now - env.said.offline < 30 * MIN ? pick("online", DIVERS.online, env, 0) : null;
    case "boot":
      if (e.who !== "user") return null;
      // Pas de groupe : rien d'autre à dire tant que ce n'est pas réglé.
      if (e.groups === 0) return pick("sansgroupe", [COACH.groupe], env, 1);
      if (env.newcomer) return pick("bonjour", DIVERS.bonjour, env, 1);
      if (env.firstSession) return null;
      if (env.hour < 5) return pick("nuit", DIVERS.nuit, env, 0) ?? pick("retour", DIVERS.retour, env, 0);
      return pick("retour", DIVERS.retour, env, 0);
    case "state":
      return env.filmsFull ? pick("plein", DIVERS.plein, env, 0) : null;
    default:
      return null;
  }
}

/** Vrai si une réplique peut sortir maintenant, vu ce qui est à l'écran et ce qui vient d'être dit. */
export function mayShow(quip: Quip, showing: Quip | null, lastShownAt: number, now: number): boolean {
  if (quip.priority === 2) return true;
  if (showing) return false;
  if (quip.priority === 0) return now - lastShownAt >= AMBIENT_GAP;
  return now - lastShownAt >= 1500;
}

/** Durée d'affichage d'une bulle : le temps de la lire, ni plus ni moins. */
export function readingTime(text: string): number {
  return Math.max(3200, Math.min(9000, 1600 + text.length * 62));
}
