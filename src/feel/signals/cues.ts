/**
 * Jouer un « signal » (son + vibration), et éviter les doublons.
 *
 * Deux sources peuvent réagir au même moment : le réseau (« combat gagné ») et l'écran
 * (« un message vert vient d'apparaître »). Le signal précis gagne : quand un son « qui veut dire
 * quelque chose » vient de partir, les sons génériques se taisent un instant.
 */
import { audio } from "../audio/engine.ts";
import { haptic } from "../haptics.ts";
import type { Cue } from "./rules.ts";

let semanticAt = -1e9;

const clock = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** À appeler quand un son porteur de sens vient de partir. */
export function semantic(): void {
  semanticAt = clock();
}

export function recentlySemantic(ms = 900): boolean {
  return clock() - semanticAt < ms;
}

export function fire(cue: Cue | null | undefined): void {
  if (!cue) return;
  if (cue.sound) audio.play(cue.sound, cue.opts);
  if (cue.haptic) haptic(cue.haptic);
}
