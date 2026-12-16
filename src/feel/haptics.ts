/**
 * Les vibrations.
 *
 * Android (Chrome, Samsung Internet) : `navigator.vibrate`, avec de vrais motifs.
 *
 * iPhone : Safari n'a pas d'API de vibration. La seule porte, c'est l'interrupteur natif
 * `<input type="checkbox" switch>` (Safari 17.4+), qui fait un petit « tic » quand un doigt le touche.
 * Depuis iOS 26.5, le déclencher par code ne marche plus : il faut un vrai doigt dessus.
 * `HapticZone` (dans ui/HapticZone.tsx) pose donc un interrupteur invisible par-dessus nos propres boutons.
 * Limites assumées : un seul « tic » par toucher, pas de motif, rien pendant un chargement.
 * Firefox Android a retiré les vibrations (v129) : silence là-bas.
 */
import { prefs } from "./settings.ts";

export const HAPTICS = {
  /** Un cran de molette. */
  tick: 6,
  soft: 9,
  tap: 12,
  select: 15,
  /** Le bouton principal. */
  press: 18,
  heavy: 38,
  shutter: [16, 38, 10],
  success: [14, 55, 24],
  warning: [26, 50, 26],
  error: [34, 40, 34, 40, 34],
  stamp: [55],
  coin: [8, 30, 8],
  win: [20, 50, 20, 50, 90],
  lose: [70, 70, 40],
  hit: 25,
  crit: [30, 30, 60],
} satisfies Record<string, number | number[]>;

export type HapticId = keyof typeof HAPTICS;

/** La révélation : de plus en plus long avec la rareté (mêmes motifs que le module cartes). */
export const REVEAL_HAPTICS: (number | number[])[] = [
  30,
  30,
  [30, 40, 60],
  [30, 40, 60],
  [30, 40, 30, 40, 120],
  [40, 40, 40, 40, 40, 40, 220],
];

type Nav = Navigator & { vibrate?: (p: number | number[]) => boolean; userActivation?: { hasBeenActive: boolean } };

/** Vrai si ce téléphone sait vibrer à la demande (Android). */
export function canVibrate(): boolean {
  return typeof navigator !== "undefined" && typeof (navigator as Nav).vibrate === "function";
}

/** iPhone ou iPad (y compris l'iPad qui se fait passer pour un Mac). */
export function isIOS(ua?: string, touchPoints?: number): boolean {
  const u = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const tp = touchPoints ?? (typeof navigator !== "undefined" ? navigator.maxTouchPoints : 0);
  return /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && tp > 1);
}

/** Vrai si un interrupteur natif peut servir de vibreur (iPhone). */
export function canSwitchHaptic(): boolean {
  return typeof window !== "undefined" && isIOS();
}

let lastAt = 0;
let allowed = true;

/** Coupe toutes les vibrations, quel que soit le réglage du joueur (pages sobres : retrait, revendication). */
export function setHapticsAllowed(on: boolean): void {
  allowed = on;
}

export function vibrate(pattern: number | number[]): boolean {
  if (!allowed || !prefs.get().haptics || !canVibrate()) return false;
  const nav = navigator as Nav;
  // Chrome refuse (et râle dans la console) tant que le joueur n'a pas touché la page.
  if (nav.userActivation && !nav.userActivation.hasBeenActive) return false;
  if (typeof document !== "undefined" && document.hidden) return false;
  // Deux vibrations collées se marchent dessus : on garde la première.
  const now = Date.now();
  const length = typeof pattern === "number" ? pattern : pattern.reduce((a, b) => a + b, 0);
  if (now - lastAt < 30 && length < 40) return false;
  lastAt = now;
  try {
    return nav.vibrate!(pattern);
  } catch {
    return false;
  }
}

export function haptic(id: HapticId): boolean {
  return vibrate(HAPTICS[id]);
}

export function hapticReveal(rank: number): boolean {
  return vibrate(REVEAL_HAPTICS[Math.max(0, Math.min(5, Math.round(rank)))]);
}

export function stopHaptics(): void {
  try {
    if (canVibrate()) (navigator as Nav).vibrate!(0);
  } catch {
    /* Rien. */
  }
}
