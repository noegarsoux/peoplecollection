import { COLLECTIONS, GOALS } from "./config";
import { findSamePerson } from "./dedupe";
import { buildCollections, buildGoals, type CardLike, type Collection, type Goal } from "./engine";
import { emitEconomy, emitNotify } from "./bridges";
import { cardTags } from "./normalize";
import type { CollectionsStore } from "./store";

export type CollectionsNote = { kind: "naissance" | "palier" | "complete" | "objectif" | "progres" | "doublon" | "limite"; text: string; collectionId?: string };

const paidKey = (gid: string, what: string) => `col:${gid}:paid:${what}`;

export class CollectionsService {
  constructor(private store: CollectionsStore, private clock: () => number = Date.now, private cfg = COLLECTIONS, private goalsCfg = GOALS) {}

  /**
   * Avant d'enregistrer une nouvelle carte : anti-doublon.
   * Si une carte récente du même joueur montre la même tenue, la nouvelle est rattachée à cette personne.
   */
  async prepareCard<T extends CardLike>(gid: string, card: T): Promise<T> {
    if (card.samePersonAs) return card;
    const cards = await this.store.loadCards(gid);
    const twin = findSamePerson(card, cards, this.cfg);
    return twin ? { ...card, samePersonAs: twin.id } : card;
  }

  /** Recalcule tout et verse les récompenses dues (idempotent). Appelé après une capture et à l'ouverture de l'écran. */
  async sync(gid: string, trigger?: CardLike) {
    const now = this.clock();
    const [cards, memberIds] = await Promise.all([this.store.loadCards(gid), this.store.memberIds(gid)]);
    const collections = buildCollections(cards, memberIds, this.cfg);
    const goals = buildGoals(gid, cards, memberIds, now, this.goalsCfg, this.cfg);
    const notes: CollectionsNote[] = [];
    const feed: string[] = [];

    for (const col of collections) {
      if (col.state !== "ouverte") continue;
      for (let i = 0; i <= col.tier; i++) {
        if (!(await this.store.claim(paidKey(gid, `${col.id}:t${i}`)))) continue;
        const tier = this.cfg.tiers[i];
        const counted = col.entries.filter((e) => e.counted);
        const contributors = [...new Set(counted.slice(0, tier.persons).map((e) => e.capturerId))];
        const finisher = counted[tier.persons - 1]?.capturerId;
        for (const uid of contributors) {
          const bonus = uid === finisher ? Math.round(tier.coins * this.cfg.finisherBonus) : 0;
          await this.store.credit(gid, uid, tier.coins + bonus);
          await emitEconomy(gid, uid, { kind: "collection.tier", id: `${gid}:${col.id}:t${i}` });
        }
        const names = await this.store.usernames(contributors);
        const who = contributors.map((u) => names[u] ?? "?").join(", ");
        if (i === 0) {
          const text = `Nouvelle collection partagée : « ${col.name} ». ${col.blurb} Ouverte par ${who} (+${tier.coins} jetons chacun). À vous de la compléter.`;
          feed.push(text);
          if (trigger && col.cardIds.includes(trigger.id)) notes.push({ kind: "naissance", text: `Tu viens d'ouvrir une collection partagée : « ${col.name} » !`, collectionId: col.id });
          await emitNotify(gid, memberIds, "collection", `Nouvelle collection : « ${col.name} »`);
        } else {
          const text = `« ${col.name} » passe ${tier.label} : ${tier.persons} personnes différentes. Contributeurs payés (+${tier.coins} jetons) : ${who}.`;
          feed.push(text);
          if (trigger && col.cardIds.includes(trigger.id)) notes.push({ kind: "palier", text: `« ${col.name} » passe ${tier.label} grâce à toi.`, collectionId: col.id });
        }
      }
      if (col.complete && (await this.store.claim(paidKey(gid, `${col.id}:complete`)))) {
        const contributors = [...new Set(col.entries.filter((e) => e.counted).map((e) => e.capturerId))];
        for (const uid of contributors) {
          await this.store.credit(gid, uid, this.cfg.complete.coins);
          await emitEconomy(gid, uid, { kind: "collection.tier", id: `${gid}:${col.id}:complete` });
        }
        feed.push(`« ${col.name} » est COMPLÈTE : tout le groupe y est. Plus personne n'a d'alibi. +${this.cfg.complete.coins} jetons pour chaque contributeur.`);
        notes.push({ kind: "complete", text: `« ${col.name} » est complète : tout le groupe y est.`, collectionId: col.id });
      }
    }

    for (const goal of goals) {
      if (!goal.done || !(await this.store.claim(paidKey(gid, `goal:${goal.id}`)))) continue;
      const counted = goal.entries.filter((e) => e.counted);
      const brought = new Map<string, number>();
      for (const e of counted) brought.set(e.capturerId, (brought.get(e.capturerId) ?? 0) + 1);
      for (const uid of memberIds) {
        const coins = this.goalsCfg.everyoneCoins + (brought.get(uid) ?? 0) * this.goalsCfg.perPersonCoins;
        await this.store.credit(gid, uid, coins);
        await emitEconomy(gid, uid, { kind: "goal.completed", id: `${gid}:${goal.id}` });
      }
      feed.push(`Objectif de groupe atteint : ${goal.title}. +${this.goalsCfg.everyoneCoins} jetons pour tout le monde, bonus pour ceux qui ont chassé.`);
      notes.push({ kind: "objectif", text: `Objectif de groupe atteint : ${goal.title} !` });
      await emitNotify(gid, memberIds, "objectif", `Objectif atteint : ${goal.title}`);
    }

    // Au-delà de 3 annonces d'un coup (rattrapage des anciennes cartes), on les regroupe.
    if (feed.length > 3) await this.store.feed(gid, `${feed.length} collections et objectifs débloqués d'un coup : ${feed.slice(0, 3).map((t) => t.split(".")[0]).join(" · ")}…`, trigger?.id);
    else for (const t of feed) await this.store.feed(gid, t, trigger?.id);

    if (trigger) notes.push(...this.progressNotes(trigger, collections, goals));
    return { collections, goals, notes };
  }

  /** Ce que la nouvelle carte a fait avancer, ou pourquoi elle ne compte pas. */
  private progressNotes(card: CardLike, collections: Collection[], goals: Goal[]): CollectionsNote[] {
    const out: CollectionsNote[] = [];
    const tags = new Set(cardTags(card));
    for (const col of collections) {
      if (!tags.has(col.id)) continue;
      const entry = col.entries.find((e) => e.person.cardIds.includes(card.id));
      if (!entry) continue;
      if (entry.firstCardId !== card.id) {
        out.push({ kind: "doublon", text: `« ${col.name} » : ${entry.person.nickname} y est déjà. Une personne ne compte qu'une fois, même sous un autre angle.`, collectionId: col.id });
      } else if (!entry.counted) {
        out.push({ kind: "limite", text: `« ${col.name} » : tu as déjà apporté ${this.cfg.maxUnlinkedPerCapturerPerDay} personnes sans compte aujourd'hui. Reviens demain ou tague le joueur photographié pour que ça compte.`, collectionId: col.id });
      } else if (col.next) {
        out.push({ kind: "progres", text: `« ${col.name} » : ${col.persons}/${col.next.persons} personnes (${col.next.label}).`, collectionId: col.id });
      }
    }
    for (const g of goals) {
      const entry = g.entries.find((e) => e.firstCardId === card.id && e.counted);
      if (entry && !g.done) out.push({ kind: "progres", text: `Objectif de groupe : ${g.progress}/${g.target}, ${g.title.replace(/^\d+ /, "")}.` });
    }
    return out.slice(0, 4);
  }
}

let instance: CollectionsService | null = null;
/** Service branché sur Redis (import paresseux pour que les tests n'aient pas besoin de @/lib/db). */
export async function collections(): Promise<CollectionsService> {
  if (instance) return instance;
  const { RedisCollectionsStore } = await import("./redis-store");
  instance = new CollectionsService(new RedisCollectionsStore());
  return instance;
}
