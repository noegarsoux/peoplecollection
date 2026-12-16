/**
 * Les règles du mini-jeu d'entraînement : où est le passant, et la photo est-elle bonne ?
 * Pur, pour être testé. Les positions sont en fractions de la largeur de la scène (0 à gauche, 1 à droite).
 */

export type Verdict = "parfait" | "correct" | "juste" | "tot" | "tard" | "vide";

export interface Pass {
  /** 1 : de gauche à droite. -1 : de droite à gauche. */
  dir: 1 | -1;
  /** Durée de la traversée, en secondes. */
  duration: number;
  /** Pause avant d'entrer en scène, en secondes. */
  delay: number;
}

/** Le passant entre et sort un peu en dehors du cadre. */
export const OFFSTAGE = 0.22;

/** Demi-largeurs des zones, autour du centre. */
export const ZONES = { parfait: 0.055, correct: 0.13, juste: 0.21 };

/**
 * Position du passant à l'instant `t` (secondes depuis le début du passage).
 * `null` : il n'est pas encore entré, ou il est déjà sorti.
 */
export function positionAt(pass: Pass, t: number, slow = 1): number | null {
  const local = (t - pass.delay) / (pass.duration * slow);
  if (local < 0 || local > 1) return null;
  const from = pass.dir === 1 ? -OFFSTAGE : 1 + OFFSTAGE;
  const to = pass.dir === 1 ? 1 + OFFSTAGE : -OFFSTAGE;
  return from + (to - from) * local;
}

/** Durée totale d'un passage (attente comprise), avant qu'il recommence. */
export function passLength(pass: Pass, slow = 1): number {
  return pass.delay + pass.duration * slow;
}

/** Le verdict d'une photo prise quand le passant est en `x` (ou absent). */
export function judge(x: number | null, dir: 1 | -1): Verdict {
  if (x === null) return "vide";
  const d = Math.abs(x - 0.5);
  if (d <= ZONES.parfait) return "parfait";
  if (d <= ZONES.correct) return "correct";
  if (d <= ZONES.juste) return "juste";
  // Raté : avant le centre dans son sens de marche, c'est trop tôt ; après, trop tard.
  const before = dir === 1 ? x < 0.5 : x > 0.5;
  return before ? "tot" : "tard";
}

export const isHit = (v: Verdict) => v === "parfait" || v === "correct" || v === "juste";

/** Vrai si le passant est assez centré pour que le viseur « accroche » (bip de mise au point). */
export function inFocus(x: number | null): boolean {
  return x !== null && Math.abs(x - 0.5) <= ZONES.correct;
}

/** Après trois ratés, le monde ralentit. */
export function slowFactor(misses: number): number {
  return misses >= 3 ? 1.9 : 1;
}

/** Les deux passages de l'entraînement : un lent, puis un rapide. */
export const PASSES: Pass[] = [
  { dir: 1, duration: 4.6, delay: 0.9 },
  { dir: -1, duration: 2.1, delay: 1.1 },
];
