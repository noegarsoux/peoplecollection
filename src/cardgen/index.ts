// Génération IA des cartes : prompt, schéma de sortie, et passage au format du jeu.
// Voir README.md pour le fonctionnement et le banc d'équilibrage.

export { CARD_PROMPT, CARD_PROMPT_WITH_SHAPE, SUBJECT_KINDS, TONES, buildCardPrompt, isTone } from "./prompt.ts";
export type { SubjectKind, Tone } from "./prompt.ts";
export { cardSchema, jsonShape, jsonShapeWith, SCHEMA_VERSION, REFUSAL_CATEGORIES, OBSERVATION_CATEGORIES } from "./schema.ts";
export type { RawCard, RefusalCategory } from "./schema.ts";
export { finalizeAnalysis } from "./finalize.ts";
export type { CardAnalysis } from "./finalize.ts";
export {
  SIGNAL_KEYS,
  SIGNAL_RUBRIC,
  auraFromSignals,
  biasFromSignals,
  cleanSignals,
  momentScore,
  momentTags,
  typeFromSignals,
} from "./signals.ts";
export type { Signals, SignalKey } from "./signals.ts";
export { lintText, isClean, tidy } from "./safety.ts";
export { FALLBACK_STRANGER, FALLBACK_TEXT, REFUSAL_MESSAGE, REFUSAL_MESSAGE_STRANGER } from "./fallback.ts";
export {
  CAPTURE_MAX_AGE_MS,
  CAPTURE_MIN_AGE_MS,
  LIVE_MAX_SIDE,
  PHOTO_CHECK_MESSAGE,
  checkTicket,
  inspectLivePhoto,
} from "./photoCheck.ts";
export type { CaptureTicket, PhotoCheck } from "./photoCheck.ts";
