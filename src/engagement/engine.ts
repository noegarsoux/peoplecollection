/**
 * Moteur pur de la couche d'engagement : aucune I/O, tout est testable.
 * Le service (service.ts) lit Redis, appelle ces fonctions, puis écrit.
 */
import { RARITIES } from "../../lib/game";
import { ENGAGEMENT as C, type NotifKind } from "./config";
import { COPY, hashStr, pick, say } from "./copy";
import { daysBetween, DAY, inSoireeOf, localTime, MINUTE } from "./time";

// --- Types -------------------------------------------------------------------

export type RarityId = "commune" | "peu-commune" | "rare" | "epique" | "legendaire" | "mythique";
export const RARITY_ORDER: RarityId[] = ["commune", "peu-commune", "rare", "epique", "legendaire", "mythique"];
// Les noms affichés viennent de lib/game.ts, source unique pour tout le jeu.
export const RARITY_LABEL = Object.fromEntries(RARITIES.map((r) => [r.id, r.label])) as Record<RarityId, string>;

/** Ce dont on a besoin d'une carte (sous-ensemble de `Card` de lib/game.ts). */
export type CardLite = {
  id: string;
  creatorId: string;
  ownerId: string;
  subjectUserId?: string | null;
  nickname: string;
  title: string;
  rarity: RarityId | string;
  holo: boolean;
  createdAt: number;
  reported?: boolean;
  /** « inconnu » (PR #7 de la base) : personne croisée dans la rue. */
  subjectKind?: string;
  /** Chemin de la photo stockée (null si elle a été effacée après l'analyse). */
  photo?: string | null;
  /** L'inconnu·e a dit oui (bonus « culot »). */
  strangerConsent?: boolean;
  type?: string;
};

export type Streak = { count: number; best: number; lastDay: string | null };
export type Rafale = { count: number; lastAt: number; keys: string[] };

export type PlayerEng = {
  uid: string;
  streak: Streak;
  rafale: Rafale;
  /** Record de rafale par jour de jeu, pour le récap. */
  rafaleBest: { day: string; n: number };
  /** Paliers de Potédex déjà payés (en %). */
  milestones: number[];
  /** Jour où on a déjà dit « il ne te manque plus que X ». */
  lastMissingNotice: string | null;
  prefs: { wantedOptOut: boolean; muted: NotifKind[] };
};

export type DexEntry = {
  key: string;
  name: string;
  subjectUserId: string | null;
  firstBy: string;
  firstAt: number;
  count: number;
  lastAt: number;
};

export type Bounty = {
  id: string;
  posterId: string;
  targetId: string;
  amount: number;
  motive: string;
  createdAt: number;
  expiresAt: number;
  status: "active" | "claimed" | "expired" | "cancelled";
  hunterId?: string;
  cardId?: string;
  resolvedAt?: number;
};

export type WantedTarget = { uid: string; reward: number; text: string; days: number };
export type WantedDay = { day: string; targets: WantedTarget[]; claims: Record<string, string[]>; settled?: boolean };

export type Notif = { id: string; at: number; kind: NotifKind; text: string; cardId?: string; push?: boolean };

export type LogEvent = { at: number; kind: "prime" | "wanted" | "rafale" | "serie"; uid: string; n: number; target?: string };

export const newPlayer = (uid: string): PlayerEng => ({
  uid,
  streak: { count: 0, best: 0, lastDay: null },
  rafale: { count: 0, lastAt: 0, keys: [] },
  rafaleBest: { day: "", n: 0 },
  milestones: [],
  lastMissingNotice: null,
  prefs: { wantedOptOut: false, muted: [] },
});

// --- Personnes -------------------------------------------------------------------

/** Même règle que le module économie : `u:{id}` pour un membre, sinon `n:` + surnom normalisé. */
export function personKeyOf(card: { subjectUserId?: string | null; nickname: string }): string {
  if (card.subjectUserId) return `u:${card.subjectUserId}`;
  return `n:${card.nickname.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")}`;
}
export const memberKey = (uid: string) => `u:${uid}`;

// --- Inconnu·es : dex de la rue -----------------------------------------------------

/**
 * Une carte d'inconnu·e ne compte pour la chasse que si la personne a dit oui, ou si sa photo
 * n'est pas gardée (carte anonyme). Une tête d'inconnu·e stockée sans accord ne rapporte rien.
 */
export const isStranger = (c: Pick<CardLite, "subjectKind">) => c.subjectKind === "inconnu";
export const strangerCounts = (c: Pick<CardLite, "subjectKind" | "photo" | "strangerConsent">) => isStranger(c) && (c.strangerConsent === true || !c.photo);

/** Case du dex de la rue : un archétype (type de carte) × une rareté. Jamais une personne précise. */
export const streetSlot = (c: Pick<CardLite, "type" | "rarity">) => `${c.type ?? "?"}:${c.rarity}`;

// --- Série de chasse --------------------------------------------------------------

export function updateStreak(s: Streak, day: string): { streak: Streak; milestone: { days: number; coins: number } | null; broke: number } {
  if (s.lastDay === day) return { streak: s, milestone: null, broke: 0 };
  const gap = s.lastDay ? daysBetween(s.lastDay, day) : Infinity;
  if (gap < 0) return { streak: s, milestone: null, broke: 0 }; // horloge en arrière : on ne touche à rien
  const count = gap === 1 ? s.count + 1 : 1;
  const broke = gap > 1 && s.count >= 2 ? s.count : 0;
  const streak = { count, best: Math.max(s.best, count), lastDay: day };
  const milestone = C.streak.milestones.find((m) => m.days === count) ?? null;
  return { streak, milestone, broke };
}

/** La série est-elle en danger (dernière capture hier, rien aujourd'hui) ? */
export const streakInDanger = (s: Streak, today: string) => s.count >= 2 && !!s.lastDay && daysBetween(s.lastDay, today) === 1;

/** Valeur affichée : une série dont le dernier jour date d'avant-hier est déjà morte. */
export const liveStreak = (s: Streak, today: string) => (s.lastDay && daysBetween(s.lastDay, today) <= 1 ? s.count : 0);

// --- Rafale -------------------------------------------------------------------------

export function updateRafale(r: Rafale, now: number, personKey: string): { rafale: Rafale; combo: number; bonus: number } {
  const inWindow = r.lastAt && now - r.lastAt <= C.rafale.windowMinutes * MINUTE;
  if (inWindow && r.keys.includes(personKey)) {
    // Même personne : la rafale ne monte pas, mais ne casse pas.
    return { rafale: { ...r, lastAt: now }, combo: r.count, bonus: 0 };
  }
  const count = inWindow ? r.count + 1 : 1;
  const keys = inWindow ? [...r.keys, personKey].slice(-20) : [personKey];
  const bonus = count >= 2 ? Math.min(C.rafale.maxBonus, C.rafale.perStep * (count - 1)) : 0;
  return { rafale: { count, lastAt: now, keys }, combo: count, bonus };
}

// --- Potédex -----------------------------------------------------------------------

export type DexProgress = { have: number; total: number; pct: number; missing: string[] };

/** Complétion = part des membres actuels du groupe (toi compris·e) que tu as capturés au moins une fois. */
export function dexProgress(myKeys: Iterable<string>, memberIds: string[]): DexProgress {
  const mine = new Set(myKeys);
  const missing = memberIds.filter((id) => !mine.has(memberKey(id)));
  const have = memberIds.length - missing.length;
  const pct = memberIds.length ? Math.floor((have / memberIds.length) * 100) : 0;
  return { have, total: memberIds.length, pct, missing };
}

export function milestonesToPay(pct: number, paid: number[], memberCount: number) {
  if (memberCount < C.potedex.minMembersForRewards) return [];
  return C.potedex.milestones.filter((m) => pct >= m.pct && !paid.includes(m.pct));
}

/** Joueurs que `uid` vient de dépasser (strictement) au nombre de membres capturés. */
export function overtaken(before: Record<string, number>, uid: string, newCount: number): { uid: string; count: number }[] {
  const old = before[uid] ?? 0;
  if (newCount <= old) return [];
  return Object.entries(before)
    .filter(([other, n]) => other !== uid && n >= old && n < newCount && n > 0)
    .map(([other, n]) => ({ uid: other, count: n }));
}

// --- Avis de recherche du jour ------------------------------------------------------------

export type WantedCandidate = { uid: string; lastCapturedAt: number | null; optOut: boolean; joinedAt: number };

export function wantedReward(days: number) {
  return Math.min(C.wanted.maxReward, C.wanted.baseReward + C.wanted.perDaySinceCaptured * Math.max(1, days));
}

/**
 * Tire les cibles du jour : les membres qui n'acceptent pas les avis sont exclus,
 * puis on prend ceux qui n'ont pas été capturés depuis le plus longtemps (hasard stable pour départager).
 */
export function pickWanted(gid: string, day: string, candidates: WantedCandidate[], now: number): WantedTarget[] {
  if (candidates.length < C.wanted.minMembers) return [];
  const eligible = candidates.filter((c) => !c.optOut);
  const scored = eligible.map((c) => {
    const since = c.lastCapturedAt ?? c.joinedAt;
    const days = Math.max(0, Math.min(30, Math.floor((now - since) / DAY)));
    return { c, days, tie: hashStr(`${gid}:${day}:${c.uid}`) };
  });
  scored.sort((a, b) => b.days - a.days || a.tie - b.tie);
  return scored.slice(0, C.wanted.targetsPerDay).map(({ c, days }) => ({
    uid: c.uid,
    days,
    reward: wantedReward(days),
    text: pick(COPY.wantedTitre, `${gid}:${day}:${c.uid}`),
  }));
}

/** Part de la prime pour le n-ième chasseur (0 = premier). */
export const wantedShare = (rank: number) => C.wanted.shares[rank] ?? 0;

// --- Drôlerie --------------------------------------------------------------------------

export function funnyScore(votes: Record<string, string> | null | undefined): number {
  return Object.values(votes ?? {}).reduce((s, e) => s + (C.funny.reactions[e] ?? 0), 0);
}

export function reactionCounts(votes: Record<string, string> | null | undefined): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(Object.keys(C.funny.reactions).map((e) => [e, 0]));
  for (const e of Object.values(votes ?? {})) if (e in out) out[e]++;
  return out;
}

/** Paliers pas encore payés que le score atteint (le palier payé ne se reprend jamais, même si des votes partent). */
export function funnyTiersToPay(score: number, paidTier: number) {
  return C.funny.tiers.map((t, i) => ({ ...t, index: i + 1 })).filter((t) => t.index > paidTier && score >= t.score);
}

// --- Récap de soirée ------------------------------------------------------------------------

export type Award = { id: keyof typeof COPY.awards; emoji: string; title: string; who: string; line: string; cardId?: string };
export type Recap = {
  day: string;
  live: boolean;
  title: string;
  captures: number;
  people: number;
  hunters: number;
  awards: Award[];
  empty: string | null;
};

export type RecapInput = {
  gid: string;
  day: string;
  live: boolean;
  cards: CardLite[];
  names: Record<string, string>;
  funny: Record<string, number>;
  log: LogEvent[];
  /** Cartes que la personne photographiée a retirées des classements. */
  vetoed: Set<string>;
};

export function computeRecap(inp: RecapInput): Recap {
  const { day, gid } = inp;
  const name = (uid: string) => inp.names[uid] ?? "Un fantôme";
  const night = inp.cards.filter((c) => inSoireeOf(c.createdAt, day)).sort((a, b) => a.createdAt - b.createdAt);
  const seed = (k: string) => `${gid}:${day}:${k}`;
  const awards: Award[] = [];
  const A = COPY.awards;
  const award = (id: keyof typeof A, who: string, vars: Record<string, string | number>, cardId?: string) =>
    awards.push({ id, emoji: A[id].emoji, title: A[id].title, who, line: say(A[id].lines, seed(id), vars), cardId });

  const byHunter = countBy(night, (c) => c.creatorId);
  const topHunter = top(byHunter);
  if (topHunter && topHunter[1] >= 2) award("tueur", name(topHunter[0]), { n: topHunter[1] });

  // La personne la plus traquée : seulement si on parle d'un membre ou d'un surnom, jamais d'une carte retirée.
  const ranked = night.filter((c) => !inp.vetoed.has(c.id) && (!isStranger(c) || strangerCounts(c)));
  // On ne désigne jamais un·e inconnu·e comme « la personne la plus traquée ».
  const byPerson = countBy(ranked.filter((c) => !isStranger(c)), (c) => personKeyOf(c));
  const topPerson = top(byPerson);
  if (topPerson && topPerson[1] >= 2) {
    const c = ranked.find((x) => personKeyOf(x) === topPerson[0])!;
    award("traque", c.subjectUserId ? name(c.subjectUserId) : c.nickname, { n: topPerson[1] });
  }

  const funniest = ranked
    .filter((c) => !c.reported && (inp.funny[c.id] ?? 0) > 0)
    .sort((a, b) => (inp.funny[b.id] ?? 0) - (inp.funny[a.id] ?? 0))[0];
  if (funniest) award("drole", `${funniest.nickname}, par ${name(funniest.creatorId)}`, { t: funniest.title, n: inp.funny[funniest.id] }, funniest.id);

  if (night.length >= 2) {
    award("premier", name(night[0].creatorId), { h: localTime(night[0].createdAt) });
    const last = night[night.length - 1];
    const h = Number(localTime(last.createdAt).split("h")[0]);
    if (h >= 2 && h < 6) award("dernier", name(last.creatorId), { h: localTime(last.createdAt) });
  }

  const lucky = [...night].sort((a, b) => RARITY_ORDER.indexOf(b.rarity as RarityId) - RARITY_ORDER.indexOf(a.rarity as RarityId))[0];
  if (lucky && RARITY_ORDER.indexOf(lucky.rarity as RarityId) >= 3)
    award("chance", name(lucky.creatorId), { r: `${RARITY_LABEL[lucky.rarity as RarityId]}${lucky.holo ? " holo" : ""}` }, lucky.id);

  const nightLog = inp.log.filter((e) => inSoireeOf(e.at, day));
  const primes = new Map<string, number>();
  for (const e of nightLog) if (e.kind === "prime" || e.kind === "wanted") primes.set(e.uid, (primes.get(e.uid) ?? 0) + e.n);
  const topPrime = top(primes);
  if (topPrime && topPrime[1] > 0) award("primes", name(topPrime[0]), { n: topPrime[1] });

  const raf = nightLog.filter((e) => e.kind === "rafale").sort((a, b) => b.n - a.n)[0];
  if (raf && raf.n >= 3) award("rafale", name(raf.uid), { n: raf.n });

  return {
    day,
    live: inp.live,
    title: pick(COPY.recapTitre, seed("titre")),
    captures: night.length,
    people: new Set(night.map(personKeyOf)).size,
    hunters: byHunter.size,
    awards,
    empty: night.length ? null : say(COPY.recapVide, seed("vide")),
  };
}

function countBy<T>(list: T[], key: (x: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return m;
}
function top(m: Map<string, number>): [string, number] | null {
  let best: [string, number] | null = null;
  for (const e of m) if (!best || e[1] > best[1]) best = e;
  return best;
}
