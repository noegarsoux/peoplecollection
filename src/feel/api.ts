/**
 * Ce que les autres modules peuvent demander aux sensations.
 *
 *   import { feel } from "@/src/feel";
 *   feel.play("coins");                      // un son du catalogue (voir audio/sounds.ts)
 *   feel.haptic("success");                  // une vibration (voir haptics.ts)
 *   feel.burstFrom(element, { rank: 4 });    // une gerbe d'éclats
 *   feel.say("Pas mal.", "narquois");        // Jetable le dit, avec sa voix
 *   feel.emit({ type: "battle.end", won: true });  // un événement de jeu : sons, vibrations et Jetable suivent
 *
 * Rien ici ne lève d'erreur : sans son, sans vibreur ou côté serveur, les appels ne font rien.
 * La même chose est disponible dans la console du navigateur : `__feel`.
 */
import { audio } from "./audio/engine.ts";
import { SOUND_IDS, type SoundId, type SoundOpts } from "./audio/sounds.ts";
import { emit, history, on } from "./bus.ts";
import { HAPTICS, haptic, vibrate, type HapticId } from "./haptics.ts";
import { bump, burst, burstFrom, flash, floatText, shake } from "./motion/fx.ts";
import { prefs, progress } from "./settings.ts";

export const feel = {
  /** Joue un son. Retourne vrai s'il est parti. */
  play: (id: SoundId, opts?: SoundOpts): boolean => audio.play(id, opts),
  /** Fait vibrer (Android). Sur iPhone, voir ui/HapticZone. */
  haptic: (id: HapticId): boolean => haptic(id),
  vibrate,
  flash,
  burst,
  burstFrom,
  floatText,
  shake,
  bump,
  /** Jetable dit une phrase. `priority` 2 coupe ce qu'il disait, 0 attend un silence. */
  say: (text: string, mood?: string, priority: 0 | 1 | 2 = 1): void => emit({ type: "say", text, mood, priority }),
  emit,
  on,
  history,
  openSettings: (): void => emit({ type: "ui", open: "settings" }),
  openInstall: (): void => emit({ type: "ui", open: "install" }),
  replayTutorial: (): void => emit({ type: "ui", open: "tutorial" }),
  prefs,
  progress,
  sounds: SOUND_IDS,
  haptics: Object.keys(HAPTICS) as HapticId[],
};

export type Feel = typeof feel;
