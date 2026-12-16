/**
 * Pont vers les autres modules, sans dépendance dure (même principe que src/engagement/bridges.ts).
 *
 * Quand un match est réglé (récompenses versées), `finalizeMatch` émet un seul événement.
 * L'app s'y abonne une fois (lib/wiring.ts) pour nourrir l'économie (quêtes, succès, pass)
 * et les défis de soirée. Sans abonné, il ne se passe rien : les tests du module n'en dépendent pas.
 */
import type { HistoryEntry } from './server/store';

export type MatchFinalizedEvent = HistoryEntry & {
  groupId: string;
  /** Niveau du bot en mode entraînement, sinon null. */
  difficulty: string | null;
};
type Hook = (ev: MatchFinalizedEvent) => Promise<unknown>;

/** Un joueur vient de défier un pote en duel (le défi attend sa réponse) ou d'attaquer son équipe de défense. */
export type ChallengeEvent = {
  groupId: string;
  matchId: string;
  mode: 'duel' | 'ghost';
  pace: 'live' | 'slow' | null;
  from: { userId: string; name: string };
  to: { userId: string; name: string };
};
type ChallengeHook = (ev: ChallengeEvent) => Promise<unknown>;

let hook: Hook | null = null;
let challengeHook: ChallengeHook | null = null;
export function setChallengeHook(fn: ChallengeHook) {
  challengeHook = fn;
}
export async function emitChallenge(ev: ChallengeEvent) {
  if (!challengeHook) return;
  try {
    await challengeHook(ev);
  } catch (e) {
    console.error('baston → autres modules', e);
  }
}
export function setMatchFinalizedHook(fn: Hook) {
  hook = fn;
}
export async function emitMatchFinalized(ev: MatchFinalizedEvent) {
  if (!hook) return;
  try {
    await hook(ev);
  } catch (e) {
    console.error('baston → autres modules', e);
  }
}
