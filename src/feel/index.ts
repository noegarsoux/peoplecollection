/**
 * Les sensations du jeu : sons, vibrations, micro-animations, Jetable, tutoriel, installation.
 *
 * L'application ne connaît que deux choses, posées dans app/layout.tsx :
 *   - `PREPAINT` (src/feel/prepaint.ts), le petit script d'avant premier affichage ;
 *   - `<FeelRoot />` (src/feel/FeelRoot.tsx), qui branche tout le reste.
 *
 * Les autres modules passent par `feel` (voir api.ts) ou par les attributs `data-feel-role`,
 * `data-sound`, `data-haptic` décrits dans signals/hooks.ts. Mode d'emploi complet : README.md.
 */
export { feel, type Feel } from "./api.ts";
export type { FeelEvent, FeelEventType } from "./bus.ts";
export type { SoundId, SoundOpts } from "./audio/sounds.ts";
export type { HapticId } from "./haptics.ts";
export type { Prefs, Progress } from "./settings.ts";
export { HapticZone } from "./ui/HapticZone";
export { SettingsPanel } from "./ui/SettingsPanel";
