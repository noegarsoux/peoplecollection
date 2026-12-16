import type { Tone } from "./ToneChoice";
import type { ClientCard } from "./ui";

/** Réponses de GET /api/me et GET /api/state, partagées par les écrans de l'app. */
export type Me = { user: { id: string; username: string; roast: Tone | null; toneAccepted: boolean }; groups: { id: string; name: string; code: string; isOwner: boolean }[] };
export type Member = { userId: string; username: string; coins: number; elo: number; films: number; filmsAt: number; lastDaily: string; team: string[]; wins: number; losses: number; captures: number; trades: number };
export type AppCard = ClientCard & { pendingConsent?: boolean };
export type State = {
  me: { id: string; username: string; isAdmin: boolean };
  group: { id: string; name: string; code: string; ownerId: string };
  member: Member;
  members: Member[];
  cards: AppCard[];
  feed: { id: string; at: number; kind: string; text: string; cardId?: string }[];
  trades: any[];
  battles: any[];
  bots: { id: string; label: string; reward: number }[];
};
