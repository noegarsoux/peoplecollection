/**
 * Service de l'économie : relie le moteur pur au stockage.
 * C'est la seule porte d'entrée utilisée par les routes et les crochets.
 */
import { type Card, rarityOf } from '@/lib/game';
import { planEvolution, planFusion, recycleValue, stageName, type EcoCard } from './cards';
import { ECONOMY as C } from './config';
import * as E from './engine';
import { seasonAt } from './seasons';
import { gameDayKey } from './time';
import type { EconomyStore } from './store';
import type { ExternalKind, GameEvent, Notification, PlayerProgress, Rarity, Reward } from './types';
import { buildView } from './view';

export interface Outcome<T = {}> {
  notifications: Notification[];
  /** Jetons versés dans Member.coins par cette opération. */
  coinsPaid: number;
  data: T;
}

export class EconomyService {
  constructor(private store: EconomyStore, private clock: () => number = Date.now) {}

  // ---- cœur : lecture-modification-écriture avec reprise ----------------------

  private async mutate<T>(gid: string, uid: string, fn: (p: PlayerProgress, now: number) => T): Promise<{ p: PlayerProgress; out: T; paid: number }> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const now = this.clock();
      const p = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, now);
      const expected = p.version;
      const seasonBefore = p.season.id;
      const pointsBefore = p.season.points;
      const out = fn(p, now);
      const toPay = p.pendingCoins;
      p.pendingCoins = 0;
      p.version = expected + 1;
      p.updatedAt = now;
      if (await this.store.saveProfile(p, expected)) {
        const delta = p.season.id === seasonBefore ? p.season.points - pointsBefore : p.season.points;
        await Promise.all([
          toPay ? this.store.addCoins(gid, uid, toPay) : null,
          delta ? this.store.addSeasonPoints(gid, p.season.id, uid, delta) : null,
        ]);
        return { p, out, paid: toPay };
      }
    }
    throw new E.EconomyError(409, 'Trop de monde en même temps, réessaie.');
  }

  /** Débite des jetons de Member.coins, exécute `fn`, rembourse si `fn` échoue. */
  private async withCoins<T>(gid: string, uid: string, cost: number, fn: () => Promise<T>): Promise<T> {
    if (cost > 0 && !(await this.store.addCoins(gid, uid, -cost))) {
      const have = (await this.store.getCoins(gid, uid)) ?? 0;
      throw new E.EconomyError(400, `Il te faut ${cost} jetons (tu en as ${have}).`);
    }
    try {
      return await fn();
    } catch (e) {
      if (cost > 0) await this.store.addCoins(gid, uid, cost);
      throw e;
    }
  }

  private async event(gid: string, uid: string, e: GameEvent, extra?: (p: PlayerProgress) => void): Promise<Outcome> {
    const { out, paid } = await this.mutate(gid, uid, (p) => {
      if (p.processedEventIds.includes(e.id)) return [];
      extra?.(p);
      return E.processEvent(p, e).notifications;
    });
    await this.announce(gid, uid, out);
    return { notifications: out, coinsPaid: paid, data: {} };
  }

  /** Les grands moments partent dans le fil du groupe. */
  private async announce(gid: string, uid: string, notes: Notification[], name = 'Quelqu’un') {
    for (const n of notes) {
      if (n.kind === 'level_up' && n.level % 10 === 0) await this.store.feed(gid, 'niveau', `🎉 ${name} passe niveau ${n.level} !`);
      if (n.kind === 'achievement' && n.tier >= 3) await this.store.feed(gid, 'succes', `🏆 ${name} débloque « ${n.name} » ${['', 'Bronze', 'Argent', 'Or', 'Platine'][n.tier]}.`);
    }
  }

  // ---- lecture ------------------------------------------------------------------

  async state(gid: string, uid: string) {
    const now = this.clock();
    const p = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, now);
    E.refresh(p, now);
    const season = seasonAt(now);
    const [board, legendaires, mythiques] = await Promise.all([
      this.store.leaderboard(gid, season.id, 20),
      this.store.rarityCount(gid, season.id, 'legendaire'),
      this.store.rarityCount(gid, season.id, 'mythique'),
    ]);
    return buildView(p, now, { board, scarcity: { legendaire: legendaires, mythique: mythiques } });
  }

  async leaderboard(gid: string) {
    return this.store.leaderboard(gid, seasonAt(this.clock()).id, 50);
  }

  // ---- crochets de capture --------------------------------------------------------

  /** Avant l'appel IA : limites personnelles. Lève une EconomyError si la capture est refusée. */
  async precheckCapture(gid: string, uid: string, input: { personKey: string | null; nickname: string; baseFilms: number }) {
    const p = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, this.clock());
    const res = E.checkCapture(p, input.personKey, input.nickname, input.baseFilms, this.clock());
    if (res.ok === false) throw new E.EconomyError(res.status, res.reason);
    return { useBonusFilm: res.useBonusFilm };
  }

  /** Après le tirage de rareté : garanties anti-malchance puis quotas de rareté du groupe. */
  async resolveRarity(gid: string, uid: string, rolled: Rarity): Promise<{ rarity: Rarity; notifications: Notification[] }> {
    const now = this.clock();
    const p = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, now);
    const notes: Notification[] = [];
    const season = seasonAt(now).id;
    const legCap = C.scarcityPerGroupPerSeason.legendaire;
    const legendaryAvailable = legCap === undefined || (await this.store.rarityCount(gid, season, 'legendaire')) < legCap;
    const pity = E.applyPity(p, rolled, now, legendaryAvailable);
    if (pity.note) notes.push(pity.note);
    let rarity = pity.rarity;
    for (;;) {
      const cap = C.scarcityPerGroupPerSeason[rarity];
      if (cap === undefined || (await this.store.reserveRarity(gid, season, rarity, cap))) break;
      const lower = E.lowerRarity(rarity);
      notes.push({ kind: 'scarcity', from: rarity, to: lower });
      rarity = lower;
    }
    return { rarity, notifications: notes };
  }

  /** Après l'enregistrement de la carte. */
  async onCapture(gid: string, uid: string, card: Card, opts: { useBonusFilm?: boolean; username?: string } = {}): Promise<Outcome> {
    const personKey = E.personKeyOf(card as Card & { subjectKind?: string });
    const res = await this.event(
      gid,
      uid,
      { type: 'card.captured', id: `cap:${card.id}`, at: this.clock(), cardId: card.id, personKey, rarity: card.rarity, holo: card.holo, isSelf: card.subjectUserId === uid },
      (p) => opts.useBonusFilm && E.consumeBonusFilm(p),
    );
    if (card.subjectUserId && card.subjectUserId !== uid) {
      await this.event(gid, card.subjectUserId, { type: 'player.captured', id: `capd:${card.id}`, at: this.clock(), byPlayerId: uid }).catch(() => null);
    }
    if (card.rarity === 'mythique') await this.store.feed(gid, 'mythique', `✨ ${opts.username ?? 'Quelqu’un'} a capturé ${rarityOf('mythique').the.toUpperCase()} de la saison : ${personKey ? card.nickname : 'un·e inconnu·e'} !`, card.id);
    await this.announce(gid, uid, res.notifications, opts.username);
    return res;
  }

  async onBattle(gid: string, uid: string, battleId: string, won: boolean, pvp: boolean) {
    return this.event(gid, uid, { type: 'battle.finished', id: `bat:${battleId}`, at: this.clock(), won, pvp });
  }

  async onTrade(gid: string, uid: string, tradeId: string) {
    return this.event(gid, uid, { type: 'trade.completed', id: `trd:${tradeId}:${uid}`, at: this.clock() });
  }

  /**
   * Événements du module engagement (prime gagnée, vote reçu, Potédex complété).
   * `id` doit être unique et stable : l'appel est idempotent.
   */
  async onExternal(gid: string, uid: string, ev: { kind: ExternalKind; id: string }) {
    return this.event(gid, uid, { type: 'external', id: `ext:${ev.kind}:${ev.id}`, at: this.clock(), kind: ev.kind });
  }

  // ---- actions du joueur -----------------------------------------------------------

  async checkin(gid: string, uid: string) {
    const now = this.clock();
    return this.event(gid, uid, { type: 'player.checkin', id: `chk:${gameDayKey(now)}`, at: now });
  }

  async claimQuest(gid: string, uid: string, questId: string): Promise<Outcome<{ reward: Reward }>> {
    const { out, paid } = await this.mutate(gid, uid, (p, now) => E.claimQuest(p, questId, now));
    await this.announce(gid, uid, out.notes);
    return { notifications: out.notes, coinsPaid: paid, data: { reward: out.reward } };
  }

  async claimSeasonTier(gid: string, uid: string, tier: number): Promise<Outcome<{ reward: Reward }>> {
    const { out, paid } = await this.mutate(gid, uid, (p, now) => E.claimSeasonTier(p, tier, now));
    return { notifications: out.notes, coinsPaid: paid, data: { reward: out.reward } };
  }

  async rerollQuest(gid: string, uid: string, questId: string): Promise<Outcome<{ cost: number }>> {
    // On calcule le coût sur une copie, on débite, puis on applique pour de vrai.
    const now = this.clock();
    const preview = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, now);
    const { coinCost } = E.rerollQuest(preview, questId, now);
    return this.withCoins(gid, uid, coinCost, async () => {
      await this.mutate(gid, uid, (p, t) => E.rerollQuest(p, questId, t));
      return { notifications: [], coinsPaid: 0, data: { cost: coinCost } };
    });
  }

  async buyFilm(gid: string, uid: string): Promise<Outcome<{ cost: number }>> {
    const now = this.clock();
    const preview = (await this.store.loadProfile(gid, uid)) ?? E.newProfile(gid, uid, now);
    E.buyFilm(preview, now); // valide les limites avant de débiter
    return this.withCoins(gid, uid, C.captures.filmPrice, async () => {
      await this.mutate(gid, uid, (p, t) => E.buyFilm(p, t));
      return { notifications: [], coinsPaid: 0, data: { cost: C.captures.filmPrice } };
    });
  }

  async setTitle(gid: string, uid: string, title: string | null) {
    await this.mutate(gid, uid, (p) => E.setTitle(p, title));
    return { notifications: [], coinsPaid: 0, data: { title } };
  }

  // ---- cartes ------------------------------------------------------------------------

  private async cards(gid: string, ids: string[]): Promise<EcoCard[]> {
    const cards = await Promise.all(ids.map((id) => this.store.getCard(id)));
    if (cards.some((c) => !c || c.groupId !== gid)) throw new E.EconomyError(404, 'Carte introuvable.');
    return cards as EcoCard[];
  }

  async fuse(gid: string, uid: string, cardIds: string[], username?: string): Promise<Outcome<{ card: EcoCard }>> {
    const cards = await this.cards(gid, cardIds);
    const plan = planFusion(cards, uid);
    // Les éclats sont vérifiés avant de toucher aux jetons.
    const pre = await this.store.loadProfile(gid, uid);
    if ((pre?.eclats ?? 0) < plan.cost.eclats) throw new E.EconomyError(400, `Il te faut ${plan.cost.eclats} éclats (tu en as ${pre?.eclats ?? 0}).`);
    return this.withCoins(gid, uid, plan.cost.coins, async () => {
      const id = `fus:${plan.result.id}:${plan.consumed.map((c) => c.id).join('+')}`;
      const res = await this.event(gid, uid, { type: 'card.fused', id, at: this.clock(), cardId: plan.result.id, newRarity: plan.result.rarity }, (p) => {
        E.debitEclats(p, plan.cost.eclats, 'Fusion', this.clock());
        if (plan.cost.coins) E.logCoinsSpent(p, plan.cost.coins, 'Fusion', this.clock());
      });
      await this.store.saveCard(plan.result);
      for (const c of plan.consumed) await this.store.retireCard(c);
      await this.store.feed(gid, 'fusion', `⚗️ ${username ?? 'Quelqu’un'} a fusionné 3 cartes de ${plan.result.nickname} : la voilà ${rarityOf(plan.result.rarity).label}${plan.result.holo ? ' holo' : ''} !`, plan.result.id);
      return { ...res, data: { card: plan.result } };
    });
  }

  async evolve(gid: string, uid: string, cardId: string, username?: string): Promise<Outcome<{ card: EcoCard }>> {
    const [card] = await this.cards(gid, [cardId]);
    const plan = planEvolution(card, uid);
    const pre = await this.store.loadProfile(gid, uid);
    if ((pre?.eclats ?? 0) < plan.cost.eclats) throw new E.EconomyError(400, `Il te faut ${plan.cost.eclats} éclats (tu en as ${pre?.eclats ?? 0}).`);
    return this.withCoins(gid, uid, plan.cost.coins, async () => {
      const res = await this.event(gid, uid, { type: 'card.evolved', id: `evo:${card.id}:${plan.result.stage}`, at: this.clock(), cardId, newStage: plan.result.stage! }, (p) => {
        E.debitEclats(p, plan.cost.eclats, 'Évolution', this.clock());
        E.logCoinsSpent(p, plan.cost.coins, 'Évolution', this.clock());
      });
      await this.store.saveCard(plan.result);
      await this.store.feed(gid, 'evolution', `🌟 ${plan.result.nickname} devient ${stageName(plan.result)} grâce à ${username ?? 'son dresseur'} !`, card.id);
      return { ...res, data: { card: plan.result } };
    });
  }

  async recycle(gid: string, uid: string, cardId: string): Promise<Outcome<{ eclats: number; coins: number }>> {
    const [card] = await this.cards(gid, [cardId]);
    if (card.ownerId !== uid) throw new E.EconomyError(403, 'Tu ne peux libérer que tes cartes.');
    const value = recycleValue(card);
    const res = await this.event(gid, uid, { type: 'card.recycled', id: `rec:${card.id}`, at: this.clock(), cardId, rarity: card.rarity }, (p) => {
      E.grant(p, value, `Carte libérée : ${card.nickname}`, this.clock(), []);
    });
    await this.store.retireCard(card);
    return { ...res, coinsPaid: res.coinsPaid, data: value };
  }
}
