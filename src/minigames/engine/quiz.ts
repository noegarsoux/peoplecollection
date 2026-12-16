/**
 * Quiz sur les cartes du groupe.
 *
 * - « Quiz des potes » : questions à choix multiples (à qui ce roast, qui porte ce titre,
 *   qui possède cette carte, laquelle a le plus d'attaque…), points à la vitesse.
 * - « Portrait-robot » : une carte à identifier, les indices tombent un par un,
 *   moins on en demande plus ça rapporte.
 *
 * Tout est tiré d'une graine : même graine, mêmes cartes, même quiz.
 */
import { RARITIES, TYPES, rarityOf } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { QUIZ, fill } from "../copy.ts";
import type { Card, QuizClue, QuizKind, QuizOption, QuizQuestion, StatId } from "../types.ts";
import type { Rand } from "../util.ts";
import { groupBy, pick, randomOf, shuffle } from "../util.ts";
import type { FightEngine } from "./fight.ts";
import { fight as defaultFight } from "./fight.ts";
import { CARD_STATS, STAT_LABEL, STAT_NAME, STAT_OF, bestStat, personKeyOf, statValue, toFighter } from "./pool.ts";

export type QuizMember = { id: string; username: string };

type Ctx = { cards: readonly Card[]; members: readonly QuizMember[]; rand: Rand; fight: FightEngine };

const LETTERS = ["a", "b", "c", "d"];
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Un texte ne doit pas contenir le surnom de la personne à deviner. */
function mentions(text: string, nickname: string): boolean {
  const n = norm(nickname).trim();
  return n.length >= 2 && norm(text).includes(n);
}

/** Mélange les propositions et leur donne des identifiants neutres. */
function finish(rand: Rand, correct: Omit<QuizOption, "id">, others: Omit<QuizOption, "id">[]): { options: QuizOption[]; answer: string } {
  const all = shuffle([{ ...correct, ok: true }, ...others.map((o) => ({ ...o, ok: false }))], rand);
  const options = all.map(({ ok: _ok, ...o }, i) => ({ ...o, id: LETTERS[i] }));
  return { options, answer: LETTERS[all.findIndex((o) => o.ok)] };
}

/**
 * Trois autres personnes que celle de la carte, avec des surnoms tous différents.
 * Renvoie null s'il n'y a pas assez de monde dans le groupe.
 */
function otherPeople(ctx: Ctx, target: Card, count = 3): Card[] | null {
  const taken = new Set([norm(target.nickname)]);
  const out: Card[] = [];
  const people = shuffle([...groupBy<Card>(ctx.cards, personKeyOf).entries()], ctx.rand);
  for (const [key, list] of people) {
    if (key === personKeyOf(target)) continue;
    const card = pick(ctx.rand, list);
    if (taken.has(norm(card.nickname))) continue;
    taken.add(norm(card.nickname));
    out.push(card);
    if (out.length === count) return out;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Générateurs de questions (chacun renvoie null s'il ne peut rien tirer de la carte)

type Maker = (ctx: Ctx, card: Card) => QuizQuestion | null;

const byPerson = (kind: "roast" | "titre", text: (c: Card) => string, min: number): Maker => (ctx, card) => {
  const quote = (text(card) ?? "").trim();
  if (quote.length < min || mentions(quote, card.nickname)) return null;
  const others = otherPeople(ctx, card);
  if (!others) return null;
  const opt = (c: Card) => ({ label: c.nickname, cardId: c.id });
  return { kind, prompt: QUIZ.prompts[kind], quote, ...finish(ctx.rand, opt(card), others.map(opt)) };
};

const makers: Record<QuizKind, Maker> = {
  roast: byPerson("roast", (c) => c.flavor, 12),
  titre: byPerson("titre", (c) => c.title, 4),

  top: (ctx, card) => {
    const others = otherPeople(ctx, card);
    if (!others) return null;
    const four = [card, ...others];
    for (const stat of shuffle(CARD_STATS, ctx.rand) as StatId[]) {
      const sorted = [...four].sort((a, b) => statValue(b, stat) - statValue(a, stat));
      if (statValue(sorted[0], stat) === statValue(sorted[1], stat)) continue;
      const opt = (c: Card) => ({ label: c.nickname, cardId: c.id });
      return {
        kind: "top",
        prompt: fill(QUIZ.prompts.top, { stat: STAT_OF[stat] }),
        ...finish(ctx.rand, opt(sorted[0]), sorted.slice(1).map(opt)),
      };
    }
    return null;
  },

  proprio: (ctx, card) => memberQuestion(ctx, card, "proprio", card.ownerId),
  photographe: (ctx, card) => memberQuestion(ctx, card, "photographe", card.creatorId),

  type: (ctx, card) => {
    const others = shuffle(TYPES.filter((t) => t !== card.type), ctx.rand).slice(0, 3);
    return {
      kind: "type",
      prompt: QUIZ.prompts.type,
      cardIds: [card.id],
      ...finish(ctx.rand, { label: card.type }, others.map((t) => ({ label: t }))),
    };
  },

  rarete: (ctx, card) => {
    const others = shuffle(RARITIES.filter((r) => r.id !== card.rarity), ctx.rand).slice(0, 3);
    const built = finish(ctx.rand, { label: rarityOf(card.rarity).label }, others.map((r) => ({ label: r.label })));
    // Les raretés se lisent mieux dans l'ordre que mélangées.
    const order = RARITIES.map((r) => r.label as string);
    const sorted = [...built.options].sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    const answerLabel = built.options.find((o) => o.id === built.answer)!.label;
    const options = sorted.map((o, i) => ({ ...o, id: LETTERS[i] }));
    return { kind: "rarete", prompt: QUIZ.prompts.rarete, cardIds: [card.id], options, answer: options.find((o) => o.label === answerLabel)!.id };
  },

  duel: (ctx, card) => {
    const rivals = shuffle(ctx.cards.filter((c) => personKeyOf(c) !== personKeyOf(card) && norm(c.nickname) !== norm(card.nickname)), ctx.rand);
    for (const rival of rivals.slice(0, 4)) {
      let wins = 0;
      const n = 40;
      const base = Math.floor(ctx.rand() * 1e9);
      for (let i = 0; i < n; i++) if (ctx.fight([toFighter(card)], [toFighter(rival)], base + i).winner === 0) wins++;
      // Une question honnête : il faut un net favori.
      if (wins >= n * 0.75 || wins <= n * 0.25) {
        const [winner, loser] = wins >= n / 2 ? [card, rival] : [rival, card];
        const opt = (c: Card) => ({ label: c.nickname, cardId: c.id });
        return { kind: "duel", prompt: QUIZ.prompts.duel, ...finish(ctx.rand, opt(winner), [opt(loser)]) };
      }
    }
    return null;
  },
};

function memberQuestion(ctx: Ctx, card: Card, kind: "proprio" | "photographe", uid: string): QuizQuestion | null {
  const right = ctx.members.find((m) => m.id === uid);
  if (!right || ctx.members.length < 2) return null;
  const others = shuffle(ctx.members.filter((m) => m.id !== uid), ctx.rand).slice(0, 3);
  return {
    kind,
    prompt: QUIZ.prompts[kind],
    cardIds: [card.id],
    ...finish(ctx.rand, { label: right.username }, others.map((m) => ({ label: m.username }))),
  };
}

/** Ordre de préférence : les questions sur les roasts d'abord, c'est le cœur du jeu. */
const KIND_WEIGHTS: [QuizKind, number][] = [
  ["roast", 4],
  ["titre", 2],
  ["top", 2],
  ["duel", 1.5],
  ["proprio", 1.5],
  ["photographe", 1],
  ["type", 1],
  ["rarete", 1],
];

function weightedKinds(rand: Rand): QuizKind[] {
  return KIND_WEIGHTS.map(([k, w]) => ({ k, r: Math.pow(rand(), 1 / w) }))
    .sort((a, b) => b.r - a.r)
    .map((x) => x.k);
}

/** Construit un Quiz des potes. Peut renvoyer moins de questions que demandé si le groupe est petit. */
export function buildPotesQuiz(
  cards: readonly Card[],
  members: readonly QuizMember[],
  seed: number,
  count: number = C.quiz.potes.questions,
  engine: FightEngine = defaultFight,
): QuizQuestion[] {
  const rand = randomOf(seed);
  const ctx: Ctx = { cards, members, rand, fight: engine };
  const out: QuizQuestion[] = [];
  const used = new Map<QuizKind, number>();
  const usedCards = new Set<string>();
  let lastKind: QuizKind | null = null;
  for (let guard = 0; out.length < count && guard < count * 12; guard++) {
    const deck = shuffle(cards, rand);
    const fresh = deck.filter((c) => !usedCards.has(c.id));
    const card = (fresh.length ? fresh : deck)[0];
    if (!card) break;
    for (const kind of weightedKinds(rand)) {
      if (kind === lastKind) continue;
      if ((used.get(kind) ?? 0) >= (kind === "roast" ? 3 : 2)) continue;
      const q = makers[kind](ctx, card);
      if (!q) continue;
      out.push(q);
      used.set(kind, (used.get(kind) ?? 0) + 1);
      usedCards.add(card.id);
      lastKind = kind;
      break;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Portrait-robot

function cluesOf(card: Card): QuizClue[] {
  const clues: QuizClue[] = [];
  const safe = (t: string) => !mentions(t, card.nickname);
  clues.push({
    kind: "signalement",
    text: fill(QUIZ.signalement, { type: card.type, rarity: rarityOf(card.rarity).label + (card.holo ? " holo" : ""), stat: STAT_NAME[bestStat(card)] }),
  });
  const traits = (card.traits ?? []).map((t) => String(t).trim()).filter((t) => t && safe(t));
  if (traits.length) clues.push({ kind: "indices", text: fill(QUIZ.indices, { traits: traits.slice(0, 4).join(", ") }) });
  if (card.title?.trim() && safe(card.title)) clues.push({ kind: "titre", text: card.title.trim() });
  if ((card.flavor ?? "").trim().length >= 12 && safe(card.flavor)) clues.push({ kind: "roast", text: card.flavor.trim() });
  if (card.photo) clues.push({ kind: "photo", blur: 22 }, { kind: "photo", blur: 9 });
  return clues;
}

/** Construit un Portrait-robot : des personnes toutes différentes, les cartes les plus riches en indices d'abord. */
export function buildRobotQuiz(cards: readonly Card[], seed: number, count: number = C.quiz.robot.targets): QuizQuestion[] {
  const rand = randomOf(seed);
  const ctx: Ctx = { cards, members: [], rand, fight: defaultFight };
  const out: QuizQuestion[] = [];
  const people = shuffle([...groupBy<Card>(cards, personKeyOf).values()], rand);
  for (const list of people) {
    if (out.length >= count) break;
    const target = [...shuffle(list, rand)].sort((a, b) => cluesOf(b).length - cluesOf(a).length)[0];
    const clues = cluesOf(target);
    // Sans au moins trois indices, il n'y a pas d'enquête.
    if (clues.length < 3) continue;
    const others = otherPeople(ctx, target);
    if (!others) continue;
    out.push({
      kind: "robot",
      prompt: QUIZ.prompts.robot,
      targetId: target.id,
      clues: clues.slice(0, C.quiz.robot.points.length),
      ...finish(rand, { label: target.nickname }, others.map((c) => ({ label: c.nickname }))),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Points

/** Quiz des potes : le maximum dans les deux premières secondes, puis ça descend jusqu'au minimum. */
export function potesPoints(elapsedMs: number): number {
  const { maxPoints, minPoints, questionMs } = C.quiz.potes;
  const free = 2000;
  if (elapsedMs <= free) return maxPoints;
  const t = Math.min(1, (elapsedMs - free) / (questionMs - free));
  return Math.round(maxPoints - t * (maxPoints - minPoints));
}

/** Portrait-robot : selon le nombre d'indices révélés (au moins un). */
export function robotPoints(cluesShown: number): number {
  const pts = C.quiz.robot.points;
  return pts[Math.min(pts.length, Math.max(1, cluesShown)) - 1];
}

export function quizCoins(mode: "potes" | "robot", score: number, correct: number, total: number): { coins: number; perfect: boolean } {
  const cfg = C.quiz[mode];
  const perfect = total > 0 && correct === total;
  return { coins: Math.floor(score / cfg.pointsPerCoin) + (perfect ? cfg.perfectBonus : 0), perfect };
}

export { STAT_LABEL };
