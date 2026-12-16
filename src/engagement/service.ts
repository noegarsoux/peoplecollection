/**
 * Service de la couche d'engagement : lit et écrit Redis, s'appuie sur le moteur pur (engine.ts).
 * Toutes les clés commencent par `eng:` (voir README.md).
 */
import { K, newId, redis } from "@/lib/db";
import { emitEconomy } from "./bridges";
import { ENGAGEMENT as C, NOTIF_LABELS, type NotifKind } from "./config";
import { COPY, say } from "./copy";
import {
  type Bounty,
  type CardLite,
  computeRecap,
  type DexEntry,
  dexProgress,
  funnyScore,
  funnyTiersToPay,
  liveStreak,
  type LogEvent,
  memberKey,
  milestonesToPay,
  newPlayer,
  type Notif,
  overtaken,
  isStranger,
  strangerCounts,
  streetSlot,
  RARITY_ORDER,
  RARITY_LABEL,
  type RarityId,
  personKeyOf,
  pickWanted,
  type PlayerEng,
  reactionCounts,
  streakInDanger,
  updateRafale,
  updateStreak,
  type WantedDay,
  wantedShare,
} from "./engine";
import { type PushSub, sendPush, vapidPublicKey } from "./push";
import { DAY, gameDayKey, gameWeekKey, lastSoireeDay, shiftDay } from "./time";

export class EngagementError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new EngagementError(status, message);
};

export const EK = {
  dex: (gid: string) => `eng:${gid}:dex`,
  pdex: (gid: string, uid: string) => `eng:${gid}:pdex:${uid}`,
  street: (gid: string, uid: string) => `eng:${gid}:street:${uid}`,
  player: (gid: string, uid: string) => `eng:${gid}:player:${uid}`,
  bounties: (gid: string) => `eng:${gid}:bounties`,
  wanted: (gid: string, day: string) => `eng:${gid}:wanted:${day}`,
  votes: (gid: string, cid: string) => `eng:${gid}:votes:${cid}`,
  funny: (gid: string) => `eng:${gid}:funny`,
  funnyTier: (gid: string) => `eng:${gid}:funnytier`,
  veto: (gid: string) => `eng:${gid}:veto`,
  inbox: (gid: string, uid: string) => `eng:${gid}:inbox:${uid}`,
  unread: (gid: string, uid: string) => `eng:${gid}:unread:${uid}`,
  log: (gid: string) => `eng:${gid}:log`,
  flags: (gid: string) => `eng:${gid}:flags`,
  push: (uid: string) => `eng:push:${uid}`,
  pushCount: (uid: string, day: string) => `eng:pushcount:${uid}:${day}`,
  groups: () => `eng:groups`,
  // clé du fil social (src/social) : on respecte son « ne pas me capturer »
  socialPrivacy: (uid: string) => `social:privacy:${uid}`,
};

type Member = { userId: string; coins: number; joinedAt: number; [k: string]: unknown };
type User = { id: string; username: string };

const db = () => redis();
const WEEK_MS = 7 * DAY;

// ---------------------------------------------------------------------------
// Aides

async function members(gid: string): Promise<Member[]> {
  const h = (await db().hgetall(K.members(gid))) as Record<string, Member> | null;
  return Object.values(h ?? {});
}

async function names(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const users = (await db().mget(...uniq.map(K.user))) as (User | null)[];
  return Object.fromEntries(users.filter(Boolean).map((u) => [u!.id, u!.username]));
}

/** Même schéma lecture-écriture que la base (saveMember) : Member est un JSON dans un champ de hash. */
async function addCoins(gid: string, uid: string, delta: number): Promise<boolean> {
  if (!delta) return true;
  const m = (await db().hget(K.members(gid), uid)) as Member | null;
  if (!m || m.coins + delta < 0) return false;
  await db().hset(K.members(gid), { [uid]: { ...m, coins: m.coins + delta } });
  return true;
}

async function loadPlayer(gid: string, uid: string): Promise<PlayerEng> {
  const p = (await db().get(EK.player(gid, uid))) as PlayerEng | null;
  return p ? { ...newPlayer(uid), ...p, prefs: { ...newPlayer(uid).prefs, ...p.prefs } } : newPlayer(uid);
}
const savePlayer = (gid: string, p: PlayerEng) => db().set(EK.player(gid, p.uid), p);

async function feed(gid: string, kind: string, text: string, cardId?: string) {
  await db().lpush(K.feed(gid), { id: newId("e"), at: Date.now(), kind, text, ...(cardId ? { cardId } : {}) });
  await db().ltrim(K.feed(gid), 0, 149);
}

async function log(gid: string, ev: LogEvent) {
  await db().lpush(EK.log(gid), ev);
  await db().ltrim(EK.log(gid), 0, C.logSize - 1);
}

async function cardsBetween(gid: string, from: number, to: number): Promise<CardLite[]> {
  const ids = (await db().zrange(K.cards(gid), from, to, { byScore: true })) as string[];
  if (!ids.length) return [];
  return ((await db().mget(...ids.map(K.card))) as (CardLite | null)[]).filter(Boolean) as CardLite[];
}

async function getCard(gid: string, cid: string): Promise<CardLite> {
  const c = (await db().get(K.card(cid))) as (CardLite & { groupId: string }) | null;
  if (!c || c.groupId !== gid) fail(404, "Carte introuvable.");
  return c!;
}

/** Refus d'être ciblé : réglage de ce module, ou « ne pas me capturer » du module social. */
async function refusesWanted(gid: string, uid: string): Promise<boolean> {
  const [p, social] = await Promise.all([loadPlayer(gid, uid), db().get(EK.socialPrivacy(uid)).catch(() => null)]);
  return p.prefs.wantedOptOut || !!(social as { blockCapture?: boolean } | null)?.blockCapture;
}

// ---------------------------------------------------------------------------
// Notifications (boîte de réception + push). Exporté pour les autres modules.

export async function notify(gid: string, uid: string, kind: NotifKind, text: string, opts: { cardId?: string; push?: boolean; url?: string } = {}) {
  const n: Notif = { id: newId("n"), at: Date.now(), kind, text, ...(opts.cardId ? { cardId: opts.cardId } : {}) };
  await db().lpush(EK.inbox(gid, uid), n);
  await db().ltrim(EK.inbox(gid, uid), 0, C.inboxSize - 1);
  await db().incr(EK.unread(gid, uid));
  if (opts.push === false) return;
  try {
    const p = await loadPlayer(gid, uid);
    if (p.prefs.muted.includes(kind)) return;
    const subs = (await db().hgetall(EK.push(uid))) as Record<string, PushSub> | null;
    if (!subs || !Object.keys(subs).length || !vapidPublicKey()) return;
    const countKey = EK.pushCount(uid, gameDayKey(Date.now()));
    const count = await db().incr(countKey);
    if (count === 1) await db().expire(countKey, 2 * 86400);
    if (count > C.push.maxPerDay) return;
    const group = (await db().get(K.group(gid))) as { name?: string } | null;
    for (const [hash, sub] of Object.entries(subs)) {
      const res = await sendPush(sub, { title: group?.name ? `People · ${group.name}` : "People", body: text, url: opts.url ?? `/?g=${gid}&hunt=1`, tag: kind });
      if (res === "gone") await db().hdel(EK.push(uid), hash);
    }
  } catch (e) {
    console.error("notification push", e);
  }
}

// ---------------------------------------------------------------------------
// Avis de recherche du jour (calcul paresseux, une fois par jour et par groupe)

async function ensureWanted(gid: string, now = Date.now()): Promise<WantedDay> {
  const day = gameDayKey(now);
  const existing = (await db().get(EK.wanted(gid, day))) as WantedDay | null;
  if (existing) return existing;
  const ms = await members(gid);
  const dex = ((await db().hgetall(EK.dex(gid))) as Record<string, DexEntry> | null) ?? {};
  const optOut = await Promise.all(ms.map((m) => refusesWanted(gid, m.userId)));
  const candidates = ms.map((m, i) => ({ uid: m.userId, joinedAt: m.joinedAt ?? now, lastCapturedAt: dex[memberKey(m.userId)]?.lastAt ?? null, optOut: optOut[i] }));
  const wd: WantedDay = { day, targets: pickWanted(gid, day, candidates, now), claims: {} };
  const created = await db().set(EK.wanted(gid, day), wd, { nx: true, ex: 10 * 86400 });
  if (!created) return ((await db().get(EK.wanted(gid, day))) as WantedDay) ?? wd;

  // On vient d'ouvrir la journée : primes de cavale pour les cibles d'hier qui ont tenu bon.
  const prev = (await db().get(EK.wanted(gid, shiftDay(day, -1)))) as WantedDay | null;
  if (prev && !prev.settled) {
    await db().set(EK.wanted(gid, prev.day), { ...prev, settled: true }, { ex: 10 * 86400 });
    for (const t of prev.targets) {
      if (prev.claims[t.uid]?.length) continue;
      if (await addCoins(gid, t.uid, C.wanted.cavaleCoins))
        await notify(gid, t.uid, "cavale", say(COPY.cavale, `${gid}:${prev.day}:${t.uid}`, { c: C.wanted.cavaleCoins }));
    }
  }
  if (wd.targets.length) {
    const n = await names(wd.targets.map((t) => t.uid));
    await feed(gid, "prime", `🎯 Avis de recherche du jour : ${wd.targets.map((t) => `${n[t.uid] ?? "?"} (${t.reward} jetons)`).join(", ")}.`);
  }
  return wd;
}

// ---------------------------------------------------------------------------
// Primes posées par les joueurs

async function allBounties(gid: string): Promise<Bounty[]> {
  const h = (await db().hgetall(EK.bounties(gid))) as Record<string, Bounty> | null;
  return Object.values(h ?? {});
}
const saveBounty = (gid: string, b: Bounty) => db().hset(EK.bounties(gid), { [b.id]: b });

async function expireBounties(gid: string, now = Date.now()) {
  const list = await allBounties(gid);
  const n = await names(list.map((b) => b.targetId));
  for (const b of list) {
    if (b.status === "active" && b.expiresAt <= now) {
      await saveBounty(gid, { ...b, status: "expired", resolvedAt: now });
      await addCoins(gid, b.posterId, b.amount);
      await notify(gid, b.posterId, "prime-ratee", say(COPY.primeExpiree, b.id, { b: n[b.targetId] ?? "ta cible", c: b.amount }));
      const cavale = Math.round(b.amount * C.bounties.cavaleShare);
      if (cavale && (await addCoins(gid, b.targetId, cavale))) await notify(gid, b.targetId, "cavale", say(COPY.primeCavale, b.id, { c: cavale }));
    }
    // ménage : on garde 14 jours d'historique
    if (b.status !== "active" && (b.resolvedAt ?? b.createdAt) < now - 14 * DAY) await db().hdel(EK.bounties(gid), b.id);
  }
}

// ---------------------------------------------------------------------------
// Photo de la semaine (attribuée paresseusement au premier passage de la semaine suivante)

async function weeklyAward(gid: string, now = Date.now()) {
  const prevWeek = gameWeekKey(now - WEEK_MS);
  const first = await db().hsetnx(EK.flags(gid), `week:${prevWeek}`, now);
  if (!first) return;
  const cards = (await cardsBetween(gid, now - 15 * DAY, now)).filter((c) => gameWeekKey(c.createdAt) === prevWeek && !c.reported);
  if (!cards.length) return;
  const vetoed = new Set((await db().smembers(EK.veto(gid))) as string[]);
  const scores = await Promise.all(cards.map((c) => db().zscore(EK.funny(gid), c.id)));
  const best = cards
    .map((c, i) => ({ c, s: Number(scores[i] ?? 0) }))
    .filter((x) => !vetoed.has(x.c.id) && x.s >= C.funny.weeklyAward.minScore)
    .sort((a, b) => b.s - a.s)[0];
  if (!best) return;
  await db().hset(EK.flags(gid), { [`week:${prevWeek}`]: best.c.id });
  await addCoins(gid, best.c.creatorId, C.funny.weeklyAward.coins);
  const n = await names([best.c.creatorId]);
  const text = say(COPY.photoSemaine, `${gid}:${prevWeek}`, { t: best.c.title, b: best.c.nickname, a: n[best.c.creatorId] ?? "?", n: best.s, c: C.funny.weeklyAward.coins });
  await feed(gid, "drole", `🏆 ${text}`, best.c.id);
  for (const m of await members(gid)) await notify(gid, m.userId, "photo-semaine", text, { cardId: best.c.id, push: m.userId === best.c.creatorId });
}

// ---------------------------------------------------------------------------
// Service

export class EngagementService {
  /**
   * À appeler juste après l'enregistrement d'une capture (route POST capture).
   * Renvoie les messages à afficher tout de suite à la personne qui a pris la photo.
   */
  async onCapture(gid: string, uid: string, username: string, card: CardLite): Promise<{ notifications: string[]; coins: number }> {
    const now = card.createdAt || Date.now();
    const day = gameDayKey(now);
    const toast: string[] = [];
    let coins = 0;
    await db().zadd(EK.groups(), { score: now, member: gid });

    if (isStranger(card)) return this.onStrangerCapture(gid, uid, card, now, day);

    const ms = await members(gid);
    const memberIds = ms.map((m) => m.userId);
    const key = personKeyOf(card);
    const subject = card.subjectUserId && memberIds.includes(card.subjectUserId) ? card.subjectUserId : null;
    const nm = await names([...memberIds]);

    // 1. Potédex du groupe + découverte
    const prevEntry = (await db().hget(EK.dex(gid), key)) as DexEntry | null;
    const entry: DexEntry = prevEntry
      ? { ...prevEntry, name: subject ? nm[subject] ?? card.nickname : card.nickname, count: prevEntry.count + 1, lastAt: now }
      : { key, name: subject ? nm[subject] ?? card.nickname : card.nickname, subjectUserId: subject, firstBy: uid, firstAt: now, count: 1, lastAt: now };
    await db().hset(EK.dex(gid), { [key]: entry });
    if (!prevEntry && subject && subject !== uid) {
      coins += C.potedex.discoveryCoins;
      toast.push(say(COPY.decouverte, `${gid}:${key}`, { b: entry.name, n: C.potedex.discoveryCoins }));
    }

    // 2. Potédex perso : compte avant/après pour les dépassements
    const before: Record<string, number> = {};
    const keysByMember = await Promise.all(memberIds.map((id) => db().hkeys(EK.pdex(gid, id)) as Promise<string[]>));
    memberIds.forEach((id, i) => (before[id] = keysByMember[i].filter((k) => k.startsWith("u:") && memberIds.includes(k.slice(2))).length));
    const mine = new Set(keysByMember[memberIds.indexOf(uid)] ?? []);
    const prevMine = (await db().hget(EK.pdex(gid, uid), key)) as { firstAt: number; count: number } | null;
    await db().hset(EK.pdex(gid, uid), { [key]: { firstAt: prevMine?.firstAt ?? now, count: (prevMine?.count ?? 0) + 1 } });
    mine.add(key);
    const prog = dexProgress(mine, memberIds);

    const player = await loadPlayer(gid, uid);
    for (const m of milestonesToPay(prog.pct, player.milestones, memberIds.length)) {
      player.milestones.push(m.pct);
      coins += m.coins;
      if (m.pct === 100) {
        const text = say(COPY.potedexComplet, `${gid}:${uid}:100`, { a: username });
        await feed(gid, "potedex", `👁️ ${text}`);
        await emitEconomy(gid, uid, { kind: "potedex.completed", id: `potedex:${gid}:${uid}:${memberIds.length}` });
        toast.push(say(COPY.potedexPalier, `${gid}:${uid}:${m.pct}`, { n: m.pct, c: m.coins }));
      } else toast.push(say(COPY.potedexPalier, `${gid}:${uid}:${m.pct}`, { n: m.pct, c: m.coins }));
    }
    if (prog.missing.length === 1 && player.lastMissingNotice !== day) {
      player.lastMissingNotice = day;
      // Le Potédex te compte aussi : quand il ne manque que toi, on le dit tel quel.
      const who = prog.missing[0] === uid ? "toi-même" : nm[prog.missing[0]] ?? "quelqu'un";
      toast.push(say(COPY.derniere, `${gid}:${uid}:${day}`, { b: who }));
    }
    if (!prevMine && key.startsWith("u:")) {
      for (const o of overtaken(before, uid, prog.have)) {
        await notify(gid, o.uid, "depasse", say(COPY.depasse, `${gid}:${uid}:${o.uid}:${prog.have}`, { a: username, x: prog.have, y: o.count }));
      }
    }

    // 3. Série de chasse et rafale
    const st = updateStreak(player.streak, day);
    player.streak = st.streak;
    if (st.milestone) {
      coins += st.milestone.coins;
      toast.push(say(COPY.seriePalier, `${gid}:${uid}:${day}`, { n: st.milestone.days, c: st.milestone.coins }));
      await log(gid, { at: now, kind: "serie", uid, n: st.milestone.days });
    }
    const rf = updateRafale(player.rafale, now, key);
    player.rafale = rf.rafale;
    if (rf.bonus) {
      coins += rf.bonus;
      toast.push(say(COPY.rafale, `${gid}:${uid}:${now}`, { n: rf.combo, c: rf.bonus }));
      if (player.rafaleBest.day !== day || rf.combo > player.rafaleBest.n) {
        player.rafaleBest = { day, n: rf.combo };
        await log(gid, { at: now, kind: "rafale", uid, n: rf.combo });
      }
    }
    await savePlayer(gid, player);

    // 4. Avis de recherche du jour
    if (subject && subject !== uid) {
      const wd = await ensureWanted(gid, now);
      const target = wd.targets.find((t) => t.uid === subject);
      if (target) {
        const hunters = wd.claims[subject] ?? [];
        if (!hunters.includes(uid)) {
          const share = wantedShare(hunters.length);
          const gain = Math.round(target.reward * share);
          wd.claims[subject] = [...hunters, uid];
          await db().set(EK.wanted(gid, wd.day), wd, { ex: 10 * 86400 });
          if (gain) {
            coins += gain;
            toast.push(say(hunters.length ? COPY.wantedDeuxieme : COPY.wantedGagne, `${gid}:${day}:${subject}:${uid}`, { b: entry.name, c: gain }));
            await log(gid, { at: now, kind: "wanted", uid, n: gain, target: subject });
            await emitEconomy(gid, uid, { kind: "bounty.won", id: `wanted:${gid}:${wd.day}:${subject}:${uid}` });
            if (!hunters.length) await feed(gid, "prime", `🎯 ${username} a capturé ${entry.name}, recherché·e du jour, et empoche ${gain} jetons.`, card.id);
          } else toast.push(say(COPY.wantedTrop, `${gid}:${day}:${subject}:${uid}`, { b: entry.name }));
        }
      }
    }

    // 5. Primes posées par les joueurs sur cette personne
    if (subject && subject !== uid) {
      for (const b of await allBounties(gid)) {
        if (b.status !== "active" || b.targetId !== subject || b.posterId === uid || b.expiresAt <= now) continue;
        await saveBounty(gid, { ...b, status: "claimed", hunterId: uid, cardId: card.id, resolvedAt: now });
        coins += b.amount;
        toast.push(say(COPY.primeGagnee, b.id, { b: entry.name, c: b.amount }));
        await log(gid, { at: now, kind: "prime", uid, n: b.amount, target: subject });
        await feed(gid, "prime", `💰 ${say(COPY.primeFeedGagnee, b.id, { a: username, b: entry.name, c: b.amount })}`, card.id);
        await notify(gid, b.posterId, "prime-gagnee", `Contrat rempli : ${username} a capturé ${entry.name}. Tes ${b.amount} jetons ont trouvé preneur.`, { cardId: card.id });
        await emitEconomy(gid, uid, { kind: "bounty.won", id: `bounty:${b.id}` });
      }
    }

    // 6. La personne capturée est prévenue
    if (subject && subject !== uid) {
      await notify(gid, subject, "capture-toi", say(COPY.captureToi, card.id, { a: username, t: card.title }), { cardId: card.id });
    }

    if (coins) await addCoins(gid, uid, coins);
    return { notifications: toast, coins };
  }

  /**
   * Capture d'un·e inconnu·e : dex de la rue (archétype × rareté), série, rafale, culot.
   * Jamais de Potédex nominatif, de prime ni de contrat sur un·e inconnu·e.
   */
  private async onStrangerCapture(gid: string, uid: string, card: CardLite, now: number, day: string) {
    if (!strangerCounts(card)) return { notifications: [COPY.rueRien], coins: 0 };
    const toast: string[] = [];
    let coins = 0;
    const slot = streetSlot(card);
    const label = `${card.type ?? "?"} ${RARITY_LABEL[card.rarity as RarityId] ?? card.rarity}`;
    const n = Number(await db().hincrby(EK.street(gid, uid), slot, 1));
    if (n === 1) {
      const gain = C.street.newSlotCoins[card.rarity] ?? 5;
      coins += gain;
      const slots = (await db().hkeys(EK.street(gid, uid))) as string[];
      toast.push(say(COPY.rueNouvelle, `${gid}:${uid}:${slot}`, { b: label, c: gain, n: 48 - slots.length }));
      if (RARITY_ORDER.every((r) => slots.includes(`${card.type}:${r}`))) {
        coins += C.street.fullRowCoins;
        toast.push(say(COPY.rueLigne, `${gid}:${uid}:${card.type}`, { b: card.type ?? "?", c: C.street.fullRowCoins }));
      }
    }
    if (card.strangerConsent) {
      coins += C.street.culotCoins;
      toast.push(say(COPY.culot, card.id, { c: C.street.culotCoins }));
    }
    const player = await loadPlayer(gid, uid);
    const st = updateStreak(player.streak, day);
    player.streak = st.streak;
    if (st.milestone) {
      coins += st.milestone.coins;
      toast.push(say(COPY.seriePalier, `${gid}:${uid}:${day}`, { n: st.milestone.days, c: st.milestone.coins }));
      await log(gid, { at: now, kind: "serie", uid, n: st.milestone.days });
    }
    const rf = updateRafale(player.rafale, now, `s:${card.id}`);
    player.rafale = rf.rafale;
    if (rf.bonus) {
      coins += rf.bonus;
      toast.push(say(COPY.rafale, `${gid}:${uid}:${now}`, { n: rf.combo, c: rf.bonus }));
      if (player.rafaleBest.day !== day || rf.combo > player.rafaleBest.n) {
        player.rafaleBest = { day, n: rf.combo };
        await log(gid, { at: now, kind: "rafale", uid, n: rf.combo });
      }
    }
    await savePlayer(gid, player);
    if (coins) await addCoins(gid, uid, coins);
    return { notifications: toast, coins };
  }

  /** À appeler quand une carte est supprimée (nettoie votes et classements). */
  async onCardDeleted(gid: string, cid: string) {
    await Promise.all([db().del(EK.votes(gid, cid)), db().zrem(EK.funny(gid), cid), db().srem(EK.veto(gid), cid), db().hdel(EK.funnyTier(gid), cid)]);
  }

  // --- état complet pour l'écran Chasse -------------------------------------------------
  async state(gid: string, uid: string) {
    const now = Date.now();
    await expireBounties(gid, now).catch((e) => console.error("primes", e));
    const wd = await ensureWanted(gid, now);
    await weeklyAward(gid, now).catch((e) => console.error("photo de la semaine", e));

    const ms = await members(gid);
    const memberIds = ms.map((m) => m.userId);
    const [nm, dexH, player, inbox, unread, bounties, vetoed, funnyTop, pdexes, cards] = await Promise.all([
      names(memberIds),
      db().hgetall(EK.dex(gid)) as Promise<Record<string, DexEntry> | null>,
      loadPlayer(gid, uid),
      db().lrange(EK.inbox(gid, uid), 0, 39) as Promise<Notif[]>,
      db().get(EK.unread(gid, uid)),
      allBounties(gid),
      db().smembers(EK.veto(gid)) as Promise<string[]>,
      db().zrange(EK.funny(gid), 0, 11, { rev: true, withScores: true }) as Promise<(string | number)[]>,
      Promise.all(memberIds.map((id) => db().hkeys(EK.pdex(gid, id)) as Promise<string[]>)),
      cardsBetween(gid, 0, now),
    ]);
    const streetH = ((await db().hgetall(EK.street(gid, uid))) as Record<string, number> | null) ?? {};
    const dex = dexH ?? {};
    const myKeys = new Set(pdexes[memberIds.indexOf(uid)] ?? []);
    const prog = dexProgress(myKeys, memberIds);
    const today = gameDayKey(now);
    const alive = new Set(cards.map(personKeyOf));
    // la carte la plus récente de chaque personne, pour la vignette du Potédex
    const latest: Record<string, string> = {};
    for (const c of cards) if (!c.reported) latest[personKeyOf(c)] = c.id; // cartes triées de la plus ancienne à la plus récente
    const byCard = Object.fromEntries(cards.map((c) => [c.id, c]));

    const ranking = memberIds
      .map((id, i) => ({ uid: id, name: nm[id] ?? "?", have: dexProgress(pdexes[i], memberIds).have }))
      .sort((a, b) => b.have - a.have);

    const funny: { cardId: string; score: number }[] = [];
    for (let i = 0; i < funnyTop.length; i += 2) {
      const cid = String(funnyTop[i]);
      if (!vetoed.includes(cid) && byCard[cid] && !byCard[cid].reported) funny.push({ cardId: cid, score: Number(funnyTop[i + 1]) });
    }

    const weekKey = gameWeekKey(now - WEEK_MS);
    const lastWeekly = String((await db().hget(EK.flags(gid), `week:${weekKey}`)) ?? "");

    return {
      today,
      potedex: {
        ...prog,
        members: memberIds.map((id) => {
          const e = dex[memberKey(id)];
          return {
            uid: id,
            name: nm[id] ?? "?",
            mine: myKeys.has(memberKey(id)),
            count: e?.count ?? 0,
            firstBy: e ? nm[e.firstBy] ?? null : null,
            lastAt: e?.lastAt ?? null,
            cardId: latest[memberKey(id)] ?? null,
          };
        }),
        // Invité·es (pas membres du groupe) : affichés à part, ne comptent pas dans la complétion.
        guests: Object.values(dex)
          .filter((e) => e.key.startsWith("n:") && alive.has(e.key))
          .map((e) => ({ key: e.key, name: e.name, count: e.count, mine: myKeys.has(e.key), cardId: latest[e.key] ?? null }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 60),
        ranking,
        milestones: C.potedex.milestones.map((m) => ({ ...m, paid: player.milestones.includes(m.pct) })),
      },
      street: { slots: streetH, rarities: RARITY_ORDER, total: 48, have: Object.keys(streetH).length },
      wanted: {
        day: wd.day,
        targets: wd.targets.map((t) => ({ ...t, name: nm[t.uid] ?? "?", hunters: (wd.claims[t.uid] ?? []).map((h) => nm[h] ?? "?"), mineClaimed: (wd.claims[t.uid] ?? []).includes(uid), isMe: t.uid === uid })),
      },
      bounties: bounties
        .filter((b) => b.status === "active" || b.posterId === uid || b.targetId === uid || b.hunterId === uid)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 30)
        .map((b) => ({ ...b, poster: nm[b.posterId] ?? "?", target: nm[b.targetId] ?? "?", hunter: b.hunterId ? nm[b.hunterId] ?? "?" : null })),
      streak: { count: liveStreak(player.streak, today), best: player.streak.best, inDanger: streakInDanger(player.streak, today), milestones: C.streak.milestones },
      funny,
      lastWeekly: byCard[lastWeekly] ? lastWeekly : null,
      inbox,
      unread: Number(unread ?? 0),
      prefs: player.prefs,
      notifLabels: NOTIF_LABELS,
      motives: C.bounties.motives,
      bountyLimits: { min: C.bounties.min, max: C.bounties.max, hours: C.bounties.durationHours },
      push: { publicKey: vapidPublicKey() },
      reactions: Object.keys(C.funny.reactions),
      consent: COPY.consentement,
    };
  }

  /** Pastille de l'en-tête : alertes non lues, série en danger, tête mise à prix. Léger, appelé souvent. */
  async badge(gid: string, uid: string) {
    const today = gameDayKey(Date.now());
    const [unread, player, wd, bounties] = await Promise.all([
      db().get(EK.unread(gid, uid)),
      loadPlayer(gid, uid),
      db().get(EK.wanted(gid, today)) as Promise<WantedDay | null>,
      allBounties(gid),
    ]);
    return {
      unread: Number(unread ?? 0),
      streak: liveStreak(player.streak, today),
      streakDanger: streakInDanger(player.streak, today),
      wantedMe: !!wd?.targets.some((t) => t.uid === uid) || bounties.some((b) => b.status === "active" && b.targetId === uid),
    };
  }

  // --- réactions / votes de drôlerie ----------------------------------------------------
  async votes(gid: string, uid: string, cid: string) {
    const [votes, vetoed, card] = await Promise.all([
      db().hgetall(EK.votes(gid, cid)) as Promise<Record<string, string> | null>,
      db().sismember(EK.veto(gid), cid),
      getCard(gid, cid).catch(() => null),
    ]);
    // Même règle que `vote` : l'écran grise les réactions au lieu de laisser taper puis refuser.
    const locked = card && isStranger(card) && !strangerCounts(card) ? COPY.votesInconnu : null;
    return { cardId: cid, counts: reactionCounts(votes), score: funnyScore(votes), mine: votes?.[uid] ?? null, vetoed: !!vetoed, locked };
  }

  async vote(gid: string, uid: string, username: string, cid: string, emoji: string | null) {
    const card = await getCard(gid, cid);
    if (card.creatorId === uid) fail(400, "Voter pour ta propre photo ? Même les dictateurs font semblant d'organiser des élections.");
    if (card.reported) fail(400, "Photo signalée : pas de votes en attendant l'admin.");
    if (isStranger(card) && !strangerCounts(card)) fail(400, COPY.votesInconnu);
    if (await db().sismember(EK.veto(gid), cid)) fail(400, "La personne sur la photo l'a retirée des classements.");
    if (emoji && !(emoji in C.funny.reactions)) fail(400, "Réaction inconnue.");
    if (emoji) await db().hset(EK.votes(gid, cid), { [uid]: emoji });
    else await db().hdel(EK.votes(gid, cid), uid);
    const votes = (await db().hgetall(EK.votes(gid, cid))) as Record<string, string> | null;
    const score = funnyScore(votes);
    await db().zadd(EK.funny(gid), { score, member: cid });

    const paidTier = Number((await db().hget(EK.funnyTier(gid), cid)) ?? 0);
    const tiers = funnyTiersToPay(score, paidTier);
    if (tiers.length) {
      const last = tiers[tiers.length - 1];
      await db().hset(EK.funnyTier(gid), { [cid]: last.index });
      const creatorGain = tiers.reduce((s, t) => s + t.creator, 0);
      await addCoins(gid, card.creatorId, creatorGain);
      await notify(gid, card.creatorId, "drole", say(COPY.drolePalier, `${cid}:${last.index}`, { b: card.nickname, l: last.label, n: score, c: creatorGain }), { cardId: cid });
      const star = card.subjectUserId && card.subjectUserId !== card.creatorId ? card.subjectUserId : null;
      if (star && (await db().hget(K.members(gid), star))) {
        const starGain = tiers.reduce((s, t) => s + t.star, 0);
        await addCoins(gid, star, starGain);
        await notify(gid, star, "drole", say(COPY.droleStar, `${cid}:${last.index}:star`, { t: card.title, c: starGain }), { cardId: cid });
      }
    }
    if (emoji) await emitEconomy(gid, card.creatorId, { kind: "vote.received", id: `vote:${cid}:${uid}` });
    return this.votes(gid, uid, cid);
  }

  /** La personne photographiée (ou l'auteur·rice) peut retirer une carte de tous les classements de drôlerie. */
  async veto(gid: string, uid: string, cid: string, on: boolean) {
    const card = await getCard(gid, cid);
    if (![card.subjectUserId, card.creatorId].includes(uid)) fail(403, "Seule la personne photographiée ou l'auteur·rice de la photo peut faire ça.");
    if (on) {
      await db().sadd(EK.veto(gid), cid);
      await db().zrem(EK.funny(gid), cid);
    } else {
      await db().srem(EK.veto(gid), cid);
      const votes = (await db().hgetall(EK.votes(gid, cid))) as Record<string, string> | null;
      await db().zadd(EK.funny(gid), { score: funnyScore(votes), member: cid });
    }
    return this.votes(gid, uid, cid);
  }

  // --- primes ---------------------------------------------------------------------------
  async postBounty(gid: string, uid: string, username: string, body: { targetId?: string; amount?: number; motive?: string }) {
    await expireBounties(gid);
    const targetId = String(body.targetId ?? "");
    const amount = Math.round(Number(body.amount));
    const motive = String(body.motive ?? "");
    if (targetId === uid) fail(400, "Mettre ta propre tête à prix, c'est un appel à l'aide. On t'aime.");
    if (!(await db().hget(K.members(gid), targetId))) fail(400, "Cette personne n'est pas dans le groupe.");
    if (await refusesWanted(gid, targetId)) fail(400, "Cette personne ne veut pas d'avis de recherche sur elle. On respecte.");
    if (!(amount >= C.bounties.min && amount <= C.bounties.max)) fail(400, `Prime entre ${C.bounties.min} et ${C.bounties.max} jetons.`);
    if (!(C.bounties.motives as readonly string[]).includes(motive)) fail(400, "Choisis un motif dans la liste.");
    const active = (await allBounties(gid)).filter((b) => b.status === "active" && b.posterId === uid);
    if (active.length >= C.bounties.maxActivePerPoster) fail(400, `${C.bounties.maxActivePerPoster} contrats en cours maximum. Laisse les tueurs à gages souffler.`);
    if (!(await addCoins(gid, uid, -amount))) fail(400, "Pas assez de jetons pour ce contrat.");
    const now = Date.now();
    const b: Bounty = { id: newId("p"), posterId: uid, targetId, amount, motive, createdAt: now, expiresAt: now + C.bounties.durationHours * 3600_000, status: "active" };
    await saveBounty(gid, b);
    const n = await names([targetId]);
    await feed(gid, "prime", `💰 ${say(COPY.primeFeed, b.id, { a: username, b: n[targetId] ?? "?", c: amount, m: motive })}`);
    await notify(gid, targetId, "prime-sur-toi", say(COPY.primeSurToi, b.id, { a: username, c: amount, m: motive }));
    return { bounty: b };
  }

  async cancelBounty(gid: string, uid: string, id: string) {
    const b = (await db().hget(EK.bounties(gid), id)) as Bounty | null;
    if (!b || b.posterId !== uid) fail(404, "Contrat introuvable.");
    if (b!.status !== "active") fail(400, "Ce contrat n'est plus actif.");
    await saveBounty(gid, { ...b!, status: "cancelled", resolvedAt: Date.now() });
    await addCoins(gid, uid, b!.amount);
    return { ok: true };
  }

  // --- réglages, boîte de réception, push -----------------------------------------------
  async setPrefs(gid: string, uid: string, body: { wantedOptOut?: boolean; muted?: string[] }) {
    const p = await loadPlayer(gid, uid);
    if (typeof body.wantedOptOut === "boolean") p.prefs.wantedOptOut = body.wantedOptOut;
    if (Array.isArray(body.muted)) p.prefs.muted = body.muted.filter((k): k is NotifKind => k in NOTIF_LABELS);
    await savePlayer(gid, p);
    if (p.prefs.wantedOptOut) {
      // Retrait immédiat : les contrats sur sa tête sont annulés et remboursés.
      for (const b of await allBounties(gid)) {
        if (b.status === "active" && b.targetId === uid) {
          await saveBounty(gid, { ...b, status: "cancelled", resolvedAt: Date.now() });
          await addCoins(gid, b.posterId, b.amount);
          await notify(gid, b.posterId, "prime-ratee", "Ta cible a quitté les avis de recherche. Contrat annulé, jetons remboursés.", { push: false });
        }
      }
      const day = gameDayKey(Date.now());
      const wd = (await db().get(EK.wanted(gid, day))) as WantedDay | null;
      if (wd?.targets.some((t) => t.uid === uid)) await db().set(EK.wanted(gid, day), { ...wd, targets: wd.targets.filter((t) => t.uid !== uid) }, { ex: 10 * 86400 });
    }
    return { prefs: p.prefs };
  }

  async markRead(gid: string, uid: string) {
    await db().set(EK.unread(gid, uid), 0);
    return { ok: true };
  }

  async subscribePush(uid: string, sub: PushSub) {
    if (!sub?.endpoint?.startsWith("https://") || !sub.keys?.p256dh || !sub.keys?.auth) fail(400, "Abonnement push invalide.");
    const hash = String(hashEndpoint(sub.endpoint));
    await db().hset(EK.push(uid), { [hash]: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } } });
    return { ok: true };
  }

  async unsubscribePush(uid: string, endpoint: string) {
    await db().hdel(EK.push(uid), String(hashEndpoint(endpoint)));
    return { ok: true };
  }

  // --- récap de soirée -----------------------------------------------------------------
  async recap(gid: string, dayParam?: string | null) {
    const now = Date.now();
    const last = lastSoireeDay(now);
    const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : last.day;
    const [y, m, d] = day.split("-").map(Number);
    const from = Date.UTC(y, m - 1, d) - DAY;
    const to = Date.UTC(y, m - 1, d) + 2 * DAY;
    const [cards, ms, logRaw, vetoed] = await Promise.all([
      cardsBetween(gid, from, to),
      members(gid),
      db().lrange(EK.log(gid), 0, C.logSize - 1) as Promise<LogEvent[]>,
      db().smembers(EK.veto(gid)) as Promise<string[]>,
    ]);
    const scores = cards.length ? await Promise.all(cards.map((c) => db().zscore(EK.funny(gid), c.id))) : [];
    const funny = Object.fromEntries(cards.map((c, i) => [c.id, Number(scores[i] ?? 0)]));
    const nm = await names([...ms.map((x) => x.userId), ...cards.map((c) => c.creatorId)]);
    const group = (await db().get(K.group(gid))) as { name?: string } | null;
    const recap = computeRecap({ gid, day, live: day === last.day && last.live, cards, names: nm, funny, log: logRaw, vetoed: new Set(vetoed) });
    return { ...recap, latest: day >= last.day, group: group?.name ?? "" };
  }

  // --- tâches planifiées (Vercel Cron) ----------------------------------------------------
  async cron(job: "evening" | "noon", now = Date.now()) {
    const gids = (await db().zrange(EK.groups(), now - 14 * DAY, now, { byScore: true })) as string[];
    const today = gameDayKey(now);
    let sent = 0;
    for (const gid of gids) {
      try {
        await ensureWanted(gid, now);
        await expireBounties(gid, now);
        await weeklyAward(gid, now);
        const ms = await members(gid);
        if (job === "evening") {
          for (const m of ms) {
            const p = await loadPlayer(gid, m.userId);
            if (streakInDanger(p.streak, today)) {
              await notify(gid, m.userId, "serie-danger", say(COPY.serieDanger, `${gid}:${m.userId}:${today}`, { n: p.streak.count }));
              sent++;
            }
          }
        } else {
          const yesterday = shiftDay(today, -1);
          if (!(await db().hsetnx(EK.flags(gid), `recap:${yesterday}`, now))) continue;
          const r = await this.recap(gid, yesterday);
          if (r.captures < 2) continue;
          const headline = r.awards[0] ? `${r.awards[0].emoji} ${r.awards[0].title} : ${r.awards[0].who}. ` : "";
          for (const m of ms) {
            await notify(gid, m.userId, "recap", `${headline}${say(COPY.recapPret, `${gid}:${yesterday}`)}`);
            sent++;
          }
        }
      } catch (e) {
        console.error("cron engagement", gid, e);
      }
    }
    return { groups: gids.length, sent };
  }
}

function hashEndpoint(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}
