/**
 * Défis de soirée. La progression n'est jamais stockée : elle est recalculée à
 * partir des vraies données (cartes, échanges, combats) sur la fenêtre de la
 * soirée. Impossible de tricher en appelant une API, et rien à synchroniser.
 */
import { rarityIndex, rarityOf } from "@/lib/game";
import type { BaseBattle, BaseTrade, Card, Challenge, ChallengeKind, PartyProgress, RarityId } from "./types";

type Template = Omit<Challenge, "id" | "createdAt">;

export const CHALLENGE_TEMPLATES: Template[] = [
  { kind: "capture_count", title: "Échauffement", description: "Capture 3 personnes pendant la soirée.", target: 3, points: 10, firstBonus: 5 },
  { kind: "capture_count", title: "Paparazzi en série", description: "Capture 8 personnes avant la fin de la soirée.", target: 8, points: 25, firstBonus: 15 },
  { kind: "capture_distinct", title: "Tournée générale", description: "Capture 5 personnes différentes.", target: 5, points: 20, firstBonus: 10 },
  { kind: "capture_rarity", title: "Chasse au trésor", description: `Capture ${rarityOf("epique").a} ou mieux.`, target: 1, minRarity: "epique", points: 30, firstBonus: 15 },
  { kind: "capture_rarity", title: "La licorne", description: `Capture ${rarityOf("legendaire").a} ou mieux.`, target: 1, minRarity: "legendaire", points: 60, firstBonus: 30 },
  { kind: "holo", title: "Ça brille !", description: "Décroche une carte holographique.", target: 1, points: 30, firstBonus: 10 },
  { kind: "trade_count", title: "Marchand de tapis", description: "Conclus 2 échanges pendant la soirée.", target: 2, points: 15, firstBonus: 10 },
  { kind: "get_captured", title: "Star du dancefloor", description: "Fais-toi photographier 3 fois (il faut être tagué·e sur la carte).", target: 3, points: 20, firstBonus: 10 },
  { kind: "battle_wins", title: "Bagarre générale", description: "Gagne 2 combats pendant la soirée.", target: 2, points: 15, firstBonus: 10 },
];

/** Petit générateur déterministe (mulberry32) pour tirer les défis d'une soirée. */
function seeded(seedStr: string) {
  let a = 0;
  for (const ch of seedStr) a = (Math.imul(a ^ ch.charCodeAt(0), 2654435761) >>> 0);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tire l'échauffement + 4 défis variés (jamais deux fois le même type). */
export function pickChallenges(seed: string, now: number, count = 5): Challenge[] {
  const rand = seeded(seed);
  const [warmup, ...rest] = CHALLENGE_TEMPLATES;
  const pool = [...rest].sort(() => rand() - 0.5);
  const picked: Template[] = [warmup];
  const kinds = new Set<ChallengeKind>([warmup.kind]);
  for (const t of pool) {
    if (picked.length >= count) break;
    if (kinds.has(t.kind)) continue;
    kinds.add(t.kind);
    picked.push(t);
  }
  return picked.map((t, i) => ({ ...t, id: `ch${i + 1}`, createdAt: now }));
}

export function flashChallenge(input: { title: string; description: string; points: number; durationMin: number }, now: number, id: string): Challenge {
  return {
    id,
    kind: "flash",
    title: input.title,
    description: input.description,
    target: 1,
    points: input.points,
    firstBonus: Math.round(input.points / 2),
    createdAt: now,
    endsAt: now + input.durationMin * 60_000,
    submissions: [],
    approved: [],
  };
}

// ---------------------------------------------------------------------------
// Événements datés par joueur

export type PartyActivity = {
  /** Cartes capturées par les invité·es pendant la soirée (accord donné), triées par date. */
  cards: Card[];
  trades: BaseTrade[];
  battles: BaseBattle[];
};

type Stamp = { at: number; card?: Card };

function eventsFor(kind: ChallengeKind, uid: string, act: PartyActivity, minRarity?: RarityId | null): Stamp[] {
  switch (kind) {
    case "capture_count":
      return act.cards.filter((c) => c.creatorId === uid).map((c) => ({ at: c.createdAt, card: c }));
    case "capture_distinct": {
      const seen = new Set<string>();
      const out: Stamp[] = [];
      for (const c of act.cards) {
        if (c.creatorId !== uid) continue;
        const who = c.subjectUserId || c.nickname.trim().toLowerCase();
        if (seen.has(who)) continue;
        seen.add(who);
        out.push({ at: c.createdAt, card: c });
      }
      return out;
    }
    case "capture_rarity":
      return act.cards.filter((c) => c.creatorId === uid && rarityIndex(c.rarity) >= rarityIndex(minRarity ?? "epique")).map((c) => ({ at: c.createdAt, card: c }));
    case "holo":
      return act.cards.filter((c) => c.creatorId === uid && c.holo).map((c) => ({ at: c.createdAt, card: c }));
    case "get_captured":
      return act.cards.filter((c) => c.subjectUserId === uid && c.creatorId !== uid).map((c) => ({ at: c.createdAt, card: c }));
    case "trade_count":
      return act.trades
        .filter((t) => t.status === "accepted" && (t.from === uid || t.to === uid))
        .map((t) => ({ at: t.resolvedAt ?? t.createdAt }))
        .sort((a, b) => a.at - b.at);
    case "battle_wins":
      return act.battles
        .filter((b) => (b.a === uid && b.winner === 0) || (b.b === uid && b.winner === 1))
        .map((b) => ({ at: b.at }))
        .sort((a, b) => a.at - b.at);
    default:
      return [];
  }
}

/** Progression d'un joueur pour un défi, et l'instant où il l'a réussi. */
export function evaluate(ch: Challenge, uid: string, act: PartyActivity): { progress: number; doneAt: number | null } {
  if (ch.kind === "flash") {
    const ok = ch.approved?.includes(uid) ?? false;
    const sub = ch.submissions?.find((s) => s.userId === uid);
    return { progress: ok ? 1 : 0, doneAt: ok ? (sub?.at ?? ch.createdAt) : null };
  }
  const ev = eventsFor(ch.kind, uid, act, ch.minRarity);
  return { progress: Math.min(ev.length, ch.target), doneAt: ev.length >= ch.target ? ev[ch.target - 1].at : null };
}

export function progressOf(uid: string, act: PartyActivity): PartyProgress {
  const mine = act.cards.filter((c) => c.creatorId === uid);
  const best = mine.reduce<RarityId | null>((b, c) => (b === null || rarityIndex(c.rarity) > rarityIndex(b) ? c.rarity : b), null);
  return {
    captures: mine.length,
    distinct: eventsFor("capture_distinct", uid, act).length,
    bestRarity: best,
    holo: mine.filter((c) => c.holo).length,
    trades: eventsFor("trade_count", uid, act).length,
    gotCaptured: eventsFor("get_captured", uid, act).length,
    battleWins: eventsFor("battle_wins", uid, act).length,
  };
}

/** Bonus par rareté pour chaque capture en soirée. */
export const CAPTURE_POINTS = [2, 3, 5, 8, 14, 27];

/** Points de base hors défis : captures (selon rareté, holo), échanges, victoires. */
export function basePoints(p: PartyProgress, mine: Card[]): number {
  const captures = mine.reduce((s, c) => s + CAPTURE_POINTS[rarityIndex(c.rarity)] + (c.holo ? 5 : 0), 0);
  return captures + p.trades * 3 + p.battleWins * 2;
}

export const rarityLabel = (id: RarityId | null) => (id ? rarityOf(id).label : "—");
