// Ce que l'écran reçoit. Les cartes sont référencées par id : le client les a déjà (state.cards).
import { COLLECTIONS, GOALS } from "./config";
import type { Collection, Goal } from "./engine";

export type CollectionView = {
  id: string;
  name: string;
  blurb: string;
  facet: string;
  free: boolean;
  state: "en_vue" | "ouverte";
  persons: number;
  tierLabel: string | null;
  next: { persons: number; label: string } | null;
  complete: boolean;
  cardIds: string[];
  people: { nickname: string; capturer: string; counted: boolean; cardIds: string[] }[];
  contributors: { name: string; persons: number }[];
  missing: string[]; // pseudos des membres pas encore dedans
  mine: number; // personnes apportées par moi
};

export type GoalView = { id: string; title: string; blurb: string; target: number; progress: number; done: boolean; end: number; contributors: { name: string; persons: number }[]; mine: number };

export function collectionView(c: Collection, me: string, names: Record<string, string>): CollectionView {
  const counted = c.entries.filter((e) => e.counted);
  const per = new Map<string, number>();
  for (const e of counted) per.set(e.capturerId, (per.get(e.capturerId) ?? 0) + 1);
  return {
    id: c.id,
    name: c.name,
    blurb: c.blurb,
    facet: c.facet,
    free: c.free,
    state: c.state,
    persons: c.persons,
    tierLabel: c.tierLabel,
    next: c.next,
    complete: c.complete,
    cardIds: c.cardIds,
    people: c.entries.map((e) => ({ nickname: e.person.nickname, capturer: names[e.capturerId] ?? "?", counted: e.counted, cardIds: e.person.cardIds.filter((id) => c.cardIds.includes(id)) })),
    contributors: [...per].map(([uid, persons]) => ({ name: names[uid] ?? "?", persons })).sort((a, b) => b.persons - a.persons),
    missing: c.missingMembers.map((u) => names[u] ?? "?"),
    mine: per.get(me) ?? 0,
  };
}

export function goalView(g: Goal, me: string, names: Record<string, string>): GoalView {
  const per = new Map<string, number>();
  for (const e of g.entries.filter((e) => e.counted)) per.set(e.capturerId, (per.get(e.capturerId) ?? 0) + 1);
  return {
    id: g.id,
    title: g.title,
    blurb: g.blurb,
    target: g.target,
    progress: Math.min(g.progress, g.target),
    done: g.done,
    end: g.end,
    contributors: [...per].map(([uid, persons]) => ({ name: names[uid] ?? "?", persons })).sort((a, b) => b.persons - a.persons),
    mine: per.get(me) ?? 0,
  };
}

/** Règles affichées dans l'écran, tirées de la config pour ne jamais être fausses. */
export const RULES = {
  birthPersons: COLLECTIONS.birthPersons,
  birthCapturers: COLLECTIONS.birthCapturers,
  maxUnlinkedPerCapturerPerDay: COLLECTIONS.maxUnlinkedPerCapturerPerDay,
  tiers: COLLECTIONS.tiers,
  complete: COLLECTIONS.complete,
  goalEveryone: GOALS.everyoneCoins,
  goalPerPerson: GOALS.perPersonCoins,
};
