// Moteur PUR des collections partagées et des objectifs de groupe : aucune I/O, testable.
import type { Card } from "@/lib/game";
import { COLLECTIONS, GOALS } from "./config";
import { cardTags, norm } from "./normalize";
import { TAGS, describeTag } from "./taxonomy";

export type CardLike = Pick<Card, "id" | "creatorId" | "ownerId" | "nickname" | "createdAt" | "type"> & {
  subjectUserId?: string | null;
  tags?: string[] | null;
  traits?: string[] | null;
  samePersonAs?: string | null;
  look?: string | null;
  subjectKind?: string | null; // "pote" | "inconnu" (PR base #7), informatif ici
};

// ---------------------------------------------------------------------------
// Personnes distinctes
//
// On compte des PERSONNES, jamais des photos. Deux cartes sont la même personne si :
//  1. elles taguent le même membre du groupe ;
//  2. elles ont le même surnom (accents, casse et ponctuation ignorés), sauf si elles taguent deux membres différents ;
//  3. une carte dit explicitement `samePersonAs` (contrôle anti-doublon à la capture, voir dedupe.ts).
// Aucune donnée biométrique : seulement le tag, le surnom, l'heure et la tenue décrite par l'IA.
// En plus, countPersons() plafonne les personnes sans compte (inconnus, potes non tagués) qu'un même joueur
// peut apporter par jour dans une même collection ou un même objectif.

export type PersonInfo = { key: string; nickname: string; subjectUserId: string | null; cardIds: string[] };

export function resolvePersons(cards: CardLike[]): Map<string, PersonInfo> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const member = new Map<string, string | null>(); // racine → membre tagué
  for (const c of cards) {
    parent.set(c.id, c.id);
    member.set(c.id, c.subjectUserId || null);
  }
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    const ma = member.get(ra);
    const mb = member.get(rb);
    if (ma && mb && ma !== mb) return; // deux membres différents : jamais la même personne
    parent.set(rb, ra);
    member.set(ra, ma || mb || null);
  };
  const byId = new Map(cards.map((c) => [c.id, c]));
  const bySubject = new Map<string, string>();
  const byNick = new Map<string, string[]>();
  for (const c of cards) {
    if (c.subjectUserId) {
      const first = bySubject.get(c.subjectUserId);
      if (first) union(first, c.id);
      else bySubject.set(c.subjectUserId, c.id);
    }
    const n = norm(c.nickname).replace(/ /g, "");
    if (n) byNick.set(n, [...(byNick.get(n) ?? []), c.id]);
  }
  for (const ids of byNick.values()) for (const id of ids.slice(1)) union(ids[0], id);
  for (const c of cards) if (c.samePersonAs && byId.has(c.samePersonAs)) union(c.samePersonAs, c.id);

  const sorted = [...cards].sort((a, b) => a.createdAt - b.createdAt);
  const out = new Map<string, PersonInfo>();
  const roots = new Map<string, PersonInfo>();
  for (const c of sorted) {
    const r = find(c.id);
    let p = roots.get(r);
    if (!p) {
      const m = member.get(r) ?? null;
      p = { key: m ? `u:${m}` : `n:${norm(byId.get(r)!.nickname).replace(/ /g, "") || r}`, nickname: c.nickname, subjectUserId: m, cardIds: [] };
      roots.set(r, p);
    }
    p.cardIds.push(c.id);
    out.set(c.id, p);
  }
  return out;
}

/** Journée de jeu (coupée à 6h, heure de Paris), comme l'économie. */
export function gameDay(at: number, startHour = GOALS.dayStartHour) {
  return new Date(at + parisOffsetMs(at) - startHour * 3_600_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Comptage commun aux collections et aux objectifs

export type Entry = {
  person: PersonInfo;
  firstCardId: string; // première carte de cette personne dans l'ensemble
  capturerId: string; // qui l'a apportée
  at: number;
  counted: boolean; // false si le joueur a dépassé son quota de personnes sans compte
};

export function countPersons(cards: CardLike[], persons: Map<string, PersonInfo>, cfg = COLLECTIONS): Entry[] {
  const seen = new Map<string, Entry>();
  for (const c of [...cards].sort((a, b) => a.createdAt - b.createdAt)) {
    const p = persons.get(c.id);
    if (!p || seen.has(p.key)) continue;
    seen.set(p.key, { person: p, firstCardId: c.id, capturerId: c.creatorId, at: c.createdAt, counted: true });
  }
  const unlinked = new Map<string, number>();
  for (const e of seen.values()) {
    if (e.person.subjectUserId) continue;
    const k = `${e.capturerId}|${gameDay(e.at)}`;
    const n = (unlinked.get(k) ?? 0) + 1;
    unlinked.set(k, n);
    if (n > cfg.maxUnlinkedPerCapturerPerDay) e.counted = false;
  }
  return [...seen.values()];
}

// ---------------------------------------------------------------------------
// Collections

export type CollectionState = "en_vue" | "ouverte";
export type Collection = {
  id: string;
  name: string;
  blurb: string;
  facet: string;
  free: boolean;
  state: CollectionState;
  persons: number; // personnes distinctes comptées
  capturers: string[];
  cardIds: string[];
  entries: Entry[];
  tier: number; // -1 = pas encore ouverte, sinon index dans cfg.tiers
  tierLabel: string | null;
  next: { persons: number; label: string } | null;
  complete: boolean;
  missingMembers: string[]; // membres du groupe pas encore dedans
  bornAt: number | null; // date de la carte qui l'a ouverte
};

export function tierFor(persons: number, cfg = COLLECTIONS) {
  let t = -1;
  cfg.tiers.forEach((x, i) => {
    if (persons >= x.persons) t = i;
  });
  return t;
}

export function buildCollections(cards: CardLike[], memberIds: string[], cfg = COLLECTIONS): Collection[] {
  const persons = resolvePersons(cards);
  const byTag = new Map<string, CardLike[]>();
  for (const c of cards) for (const t of cardTags(c)) byTag.set(t, [...(byTag.get(t) ?? []), c]);

  const out: Collection[] = [];
  for (const [tag, list] of byTag) {
    const info = describeTag(tag);
    if (!info) continue;
    const entries = countPersons(list, persons, cfg);
    const counted = entries.filter((e) => e.counted);
    if (counted.length < cfg.teaserPersons) continue;
    const capturers = [...new Set(counted.map((e) => e.capturerId))];
    const open = counted.length >= cfg.birthPersons && capturers.length >= cfg.birthCapturers;
    const tier = open ? tierFor(counted.length, cfg) : -1;
    const inside = new Set(counted.map((e) => e.person.subjectUserId).filter(Boolean));
    const missingMembers = memberIds.filter((m) => !inside.has(m));
    const nextTier = cfg.tiers[tier + 1];
    // date d'ouverture : la carte qui a fait atteindre le seuil (approximation : la n-ième personne comptée)
    const bornAt = open ? counted[cfg.birthPersons - 1].at : null;
    out.push({
      id: tag,
      name: info.name,
      blurb: info.blurb,
      facet: info.facet,
      free: info.free,
      state: open ? "ouverte" : "en_vue",
      persons: counted.length,
      capturers,
      cardIds: list.map((c) => c.id),
      entries,
      tier,
      tierLabel: tier >= 0 ? cfg.tiers[tier].label : null,
      next: open ? (nextTier ? { persons: nextTier.persons, label: nextTier.label } : null) : { persons: cfg.birthPersons, label: "Ouverture" },
      complete: open && memberIds.length >= cfg.complete.minMembers && missingMembers.length === 0,
      missingMembers,
      bornAt,
    });
  }
  return out.sort((a, b) => Number(b.state === "ouverte") - Number(a.state === "ouverte") || b.persons - a.persons || a.name.localeCompare(b.name, "fr"));
}

// ---------------------------------------------------------------------------
// Objectifs de groupe (coopératifs, tournants chaque semaine)

export type GoalDef = { id: string; kind: "tag" | "type"; key: string; target: number; title: string; blurb: string };
export type Goal = GoalDef & { progress: number; entries: Entry[]; done: boolean; start: number; end: number };

const PARIS = "Europe/Paris";
function parisOffsetMs(at: number) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: PARIS, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(at))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** Semaine de jeu : du lundi 6h au lundi 6h suivant, heure de Paris. */
export function goalPeriod(now: number, g = GOALS) {
  const local = now + parisOffsetMs(now) - g.dayStartHour * 3_600_000; // décalé : la journée commence à 6h
  const d = new Date(local);
  const dow = (d.getUTCDay() + 6) % 7; // lundi = 0
  const mondayLocal = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow) + g.dayStartHour * 3_600_000;
  const start = mondayLocal - parisOffsetMs(mondayLocal);
  const nextLocal = mondayLocal + 7 * 86_400_000;
  const end = nextLocal - parisOffsetMs(nextLocal);
  const key = new Date(mondayLocal).toISOString().slice(0, 10);
  return { key, start, end };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function pick<T>(list: readonly T[], seed: string): T {
  return list[hash(seed) % list.length];
}

const CARD_TYPES = ["Ambianceur", "Chill", "Stratège", "Chaos", "Danseur", "Charmeur", "Gourmand", "Nocturne"] as const;
const TYPE_PHRASE: Record<string, string> = {
  Ambianceur: "des Ambianceurs, ceux qui mettent le feu (au sens propre, parfois)",
  Chill: "des Chill, détendus jusqu'à l'encéphalogramme plat",
  Stratège: "des Stratèges, qui expliquent un truc que personne n'a demandé",
  Chaos: "des Chaos, à ne jamais laisser seuls avec un briquet",
  Danseur: "des Danseurs, un danger public sur la piste",
  Charmeur: "des Charmeurs, avec le regard de quelqu'un qui doit de l'argent",
  Gourmand: "des Gourmands, toujours la bouche pleine",
  Nocturne: "des Nocturnes, ceux qui ne rentrent jamais",
};

export function goalTarget(memberCount: number, g = GOALS) {
  return Math.max(g.minTarget, Math.min(g.maxTarget, memberCount));
}

/** Les 3 objectifs de la semaine pour un groupe : une action, un type de carte, une tenue/un objet/un lieu. Déterministe. */
export function goalsFor(gid: string, periodKey: string, memberCount: number, g = GOALS): GoalDef[] {
  const base = goalTarget(memberCount, g);
  const seed = `${gid}|${periodKey}`;
  const action = pick(g.actionPool, `${seed}|a`);
  const thing = pick(g.thingPool, `${seed}|t`);
  const type = pick(CARD_TYPES, `${seed}|y`);
  const def = (tagId: string) => TAGS.find((d) => d.id === tagId)!;
  const a = def(action);
  const t = def(thing);
  return [
    { id: `${periodKey}:${action}`, kind: "tag", key: action, target: base, title: `${base} personnes différentes, trait « ${a.label} »`, blurb: a.blurb },
    { id: `${periodKey}:type:${type}`, kind: "type", key: type, target: base, title: `${base} personnes différentes en carte ${type}`, blurb: `Le groupe doit réunir ${TYPE_PHRASE[type]}.` },
    { id: `${periodKey}:${thing}`, kind: "tag", key: thing, target: Math.min(g.maxTarget, base + 1), title: `${Math.min(g.maxTarget, base + 1)} personnes différentes, trait « ${t.label} »`, blurb: t.blurb },
  ];
}

export function buildGoals(gid: string, cards: CardLike[], memberIds: string[], now: number, g = GOALS, cfg = COLLECTIONS): Goal[] {
  const period = goalPeriod(now, g);
  const persons = resolvePersons(cards); // sur toutes les cartes : une personne déjà vue garde son identité
  const inPeriod = cards.filter((c) => c.createdAt >= period.start && c.createdAt < period.end);
  return goalsFor(gid, period.key, memberIds.length, g).map((d) => {
    const list = inPeriod.filter((c) => (d.kind === "type" ? c.type === d.key : cardTags(c).includes(d.key)));
    const entries = countPersons(list, persons, cfg);
    const progress = entries.filter((e) => e.counted).length;
    return { ...d, progress, entries, done: progress >= d.target, start: period.start, end: period.end };
  });
}
