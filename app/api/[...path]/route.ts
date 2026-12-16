import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { redis, K, newId } from "@/lib/db";
import { createSession, clearSession, currentUserId } from "@/lib/auth";
import { analyzePhoto } from "@/lib/ai";
import { removeCard } from "@/lib/cards";
import { forgetGroup, forgetMember, forgetUser } from "@/lib/cleanup";
import { readPhoto, savePhoto } from "@/lib/photos";
import { appLink, wireModules } from "@/lib/wiring";
import { CAPTURE_MAX_AGE_MS, PHOTO_CHECK_MESSAGE, checkTicket, inspectLivePhoto, isTone, type CaptureTicket, type SubjectKind, type Tone } from "@/src/cardgen/index";
import { collections, normalizeTags, type CollectionsNote } from "@/src/collections";
import {
  type Card,
  BOT_LEVELS,
  botTeam,
  buildAbilities,
  buildCardStats,
  currentFilms,
  eloUpdate,
  FILM_MAX,
  levelFromXp,
  MAX_LEVEL,
  rng,
  rollRarity,
  simulateBattle,
  TRAIN_COST,
  TRAIN_XP,
  rarityOf,
} from "@/lib/game";
import { economy, EconomyError, personKeyOf } from "@/src/economy";
import { engagement, notify } from "@/src/engagement";
import { afterCapture, assertCaptureAllowed, pendingCardIds, socialCtx, visibleCards } from "@/src/social";
import { SocialError } from "@/src/social/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

// Relie les modules entre eux (économie, chasse, social, collections, combat) : voir lib/wiring.ts.
wireModules();

// ---------------------------------------------------------------------------
// Types stockés

type User = {
  id: string;
  username: string;
  passHash: string;
  createdAt: number;
  // Ton choisi pour SES cartes (celles où cette personne est photographiée). Absent tant que l'accueil n'est pas validé.
  roast?: Tone;
  // Date où la personne a accepté l'avertissement sur le ton du jeu.
  toneAcceptedAt?: number;
};
type Group = { id: string; name: string; code: string; ownerId: string; createdAt: number };
type Member = {
  userId: string;
  coins: number;
  elo: number;
  films: number;
  filmsAt: number;
  lastDaily: string;
  team: string[];
  wins: number;
  losses: number;
  captures: number;
  trades: number;
  joinedAt: number;
};
type FeedEvent = { id: string; at: number; kind: string; text: string; cardId?: string };
type Trade = {
  id: string;
  from: string;
  to: string;
  give: string[];
  take: string[];
  coinsGive: number;
  coinsTake: number;
  message: string;
  status: "pending" | "accepted" | "declined" | "cancelled" | "failed";
  createdAt: number;
  resolvedAt?: number;
};
type BattleRecord = {
  id: string;
  at: number;
  a: string;
  b: string; // userId ou "bot:<niveau>"
  teamA: any[];
  teamB: any[];
  seed: number;
  winner: 0 | 1;
  delta: number;
  reward: number;
};

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};
// L'économie ne doit jamais casser une action déjà faite : on journalise et on continue.
const ecoSafe = (e: unknown) => {
  console.error("économie", e);
  return null;
};

// ---------------------------------------------------------------------------
// Aides

const db = () => redis();

async function getJSON<T>(key: string): Promise<T | null> {
  return ((await db().get(key)) as T) ?? null;
}

async function requireUser(): Promise<User> {
  const uid = await currentUserId();
  if (!uid) fail(401, "Connecte-toi d'abord.");
  const user = await getJSON<User>(K.user(uid!));
  if (!user) fail(401, "Session expirée, reconnecte-toi.");
  return user!;
}

async function requireMember(user: User, gid: string) {
  if (!gid) fail(400, "Groupe manquant.");
  const [group, raw] = await Promise.all([getJSON<Group>(K.group(gid)), db().hget(K.members(gid), user.id)]);
  if (!group || !raw) fail(403, "Tu ne fais pas partie de ce groupe.");
  const member = refreshMember(raw as Member);
  return { group: group!, member };
}

function refreshMember(m: Member): Member {
  const f = currentFilms(m.films, m.filmsAt);
  return { ...m, films: f.films, filmsAt: f.filmsAt };
}

async function saveMember(gid: string, m: Member) {
  await db().hset(K.members(gid), { [m.userId]: m });
}

async function allMembers(gid: string): Promise<Member[]> {
  const h = (await db().hgetall(K.members(gid))) as Record<string, Member> | null;
  return Object.values(h ?? {}).map(refreshMember);
}

async function cardsOf(gid: string): Promise<Card[]> {
  const ids = (await db().zrange(K.cards(gid), 0, -1, { rev: true })) as string[];
  if (!ids.length) return [];
  const cards = (await db().mget(...ids.map(K.card))) as (Card | null)[];
  return cards.filter(Boolean) as Card[];
}

async function getCard(gid: string, cid: string): Promise<Card> {
  const card = await getJSON<Card>(K.card(cid));
  if (!card || card.groupId !== gid) fail(404, "Carte introuvable.");
  return card!;
}

async function pushFeed(gid: string, ev: Omit<FeedEvent, "id" | "at">) {
  const full: FeedEvent = { id: newId("e"), at: Date.now(), ...ev };
  await db().lpush(K.feed(gid), full);
  await db().ltrim(K.feed(gid), 0, 149);
}

async function usernames(ids: string[]): Promise<Record<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return {};
  const users = (await db().mget(...uniq.map(K.user))) as (User | null)[];
  return Object.fromEntries(users.filter(Boolean).map((u) => [u!.id, u!.username]));
}

const today = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Brussels" });

function newMember(userId: string): Member {
  return { userId, coins: 100, elo: 1000, films: FILM_MAX, filmsAt: Date.now(), lastDaily: "", team: [], wins: 0, losses: 0, captures: 0, trades: 0, joinedAt: Date.now() };
}

function inviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

const battleCard = (c: Card) => ({ id: c.id, nickname: c.nickname, title: c.title, type: c.type, stats: c.stats, xp: c.xp, holo: c.holo, abilities: c.abilities, rarity: c.rarity });

function canDelete(card: Card, user: User, group: Group) {
  return [card.creatorId, card.ownerId, card.subjectUserId, group.ownerId].includes(user.id);
}

// Une carte supprimée disparaît de tous les modules d'un coup : voir lib/cards.ts.
const deleteCard = (gid: string, card: Card) => removeCard(gid, card);

// ---------------------------------------------------------------------------
// Routes

type Ctx = { req: NextRequest; path: string[]; body: any };

const routes: Record<string, (ctx: Ctx) => Promise<any>> = {
  // --- comptes -------------------------------------------------------------
  "POST auth/register": async ({ body }) => {
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    if (!/^[\p{L}\p{N}_.\- ]{2,20}$/u.test(username)) fail(400, "Pseudo de 2 à 20 caractères (lettres, chiffres, espace, _ . -).");
    if (password.length < 6) fail(400, "Mot de passe de 6 caractères minimum.");
    const id = newId("u");
    const ok = await db().set(K.username(username), id, { nx: true });
    if (!ok) fail(409, "Ce pseudo est déjà pris.");
    const user: User = { id, username, passHash: await bcrypt.hash(password, 10), createdAt: Date.now() };
    await db().set(K.user(id), user);
    await createSession(id);
    return { ok: true };
  },

  "POST auth/login": async ({ body }) => {
    const id = (await db().get(K.username(String(body.username ?? "").trim()))) as string | null;
    const user = id ? await getJSON<User>(K.user(id)) : null;
    if (!user || !(await bcrypt.compare(String(body.password ?? ""), user.passHash))) fail(401, "Pseudo ou mot de passe incorrect.");
    await createSession(user!.id);
    return { ok: true };
  },

  "POST auth/logout": async () => {
    await clearSession();
    return { ok: true };
  },

  "GET me": async () => {
    const user = await requireUser();
    const gids = (await db().smembers(K.userGroups(user.id))) as string[];
    const groups = (gids.length ? ((await db().mget(...gids.map(K.group))) as (Group | null)[]) : []).filter(Boolean) as Group[];
    return { user: { id: user.id, username: user.username, roast: user.roast ?? null, toneAccepted: !!user.toneAcceptedAt }, groups: groups.map((g) => ({ id: g.id, name: g.name, code: g.code, isOwner: g.ownerId === user.id })) };
  },

  // Ton des cartes où cette personne apparaît. Le premier appel doit aussi accepter l'avertissement.
  "POST me/roast": async ({ body }) => {
    const user = await requireUser();
    if (!isTone(body.mode)) fail(400, "Ton inconnu.");
    if (!user.toneAcceptedAt && body.accept !== true) fail(400, "Il faut accepter le ton du jeu pour continuer.");
    const next: User = { ...user, roast: body.mode, toneAcceptedAt: user.toneAcceptedAt ?? Date.now() };
    await db().set(K.user(user.id), next);
    return { ok: true, roast: next.roast };
  },

  // Supprime le compte, toutes ses cartes et toutes les cartes où il apparaît.
  "POST me/delete": async ({ body }) => {
    const user = await requireUser();
    if (!(await bcrypt.compare(String(body.password ?? ""), user.passHash))) fail(401, "Mot de passe incorrect.");
    const gids = (await db().smembers(K.userGroups(user.id))) as string[];
    for (const gid of gids) {
      for (const c of await cardsOf(gid)) {
        if (c.ownerId === user.id || c.creatorId === user.id || c.subjectUserId === user.id) await deleteCard(gid, c);
      }
      await db().hdel(K.members(gid), user.id);
      await forgetMember(gid, user.id);
    }
    await db().del(K.user(user.id), K.username(user.username), K.userGroups(user.id));
    await forgetUser(user.id);
    await clearSession();
    return { ok: true };
  },

  // --- demandes de retrait (page publique /retrait, sans compte) ------------------
  "POST removals": async ({ req, body }) => {
    const description = String(body.description ?? "").trim().slice(0, 800);
    const where = String(body.where ?? "").trim().slice(0, 200);
    const contact = String(body.contact ?? "").trim().slice(0, 200);
    if (description.length < 10) fail(400, "Décris-toi ou décris la photo en quelques mots.");
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
    const rate = await db().incr(`removals:rate:${ip}`);
    await db().expire(`removals:rate:${ip}`, 3600);
    if (rate > 5) fail(429, "Trop de demandes, réessaie dans une heure.");
    await db().lpush("removals", { id: newId("r"), at: Date.now(), description, where, contact, status: "open" });
    await db().ltrim("removals", 0, 499);
    return { ok: true };
  },

  // visibles par les admins de groupe, qui suppriment les cartes concernées
  "GET removals": async () => {
    const user = await requireUser();
    const gids = (await db().smembers(K.userGroups(user.id))) as string[];
    const groups = (gids.length ? ((await db().mget(...gids.map(K.group))) as (Group | null)[]) : []).filter(Boolean) as Group[];
    if (!groups.some((g) => g.ownerId === user.id)) fail(403, "Réservé aux admins de groupe.");
    return { requests: ((await db().lrange("removals", 0, 99)) as any[]).filter((r) => r.status === "open") };
  },

  "POST removals/close": async ({ body }) => {
    const user = await requireUser();
    const gids = (await db().smembers(K.userGroups(user.id))) as string[];
    const groups = (gids.length ? ((await db().mget(...gids.map(K.group))) as (Group | null)[]) : []).filter(Boolean) as Group[];
    if (!groups.some((g) => g.ownerId === user.id)) fail(403, "Réservé aux admins de groupe.");
    const all = (await db().lrange("removals", 0, 499)) as any[];
    const i = all.findIndex((r) => r.id === body.id);
    if (i < 0) fail(404, "Demande introuvable.");
    await db().lset("removals", i, { ...all[i], status: "closed", closedBy: user.id, closedAt: Date.now() });
    return { ok: true };
  },

  // --- groupes -------------------------------------------------------------
  "POST groups": async ({ body }) => {
    const user = await requireUser();
    const name = String(body.name ?? "").trim().slice(0, 40);
    if (name.length < 2) fail(400, "Donne un nom au groupe.");
    const id = newId("g");
    let code = inviteCode();
    while (!(await db().set(K.groupCode(code), id, { nx: true }))) code = inviteCode();
    const group: Group = { id, name, code, ownerId: user.id, createdAt: Date.now() };
    await db().set(K.group(id), group);
    await saveMember(id, newMember(user.id));
    await db().sadd(K.userGroups(user.id), id);
    await pushFeed(id, { kind: "groupe", text: `${user.username} a créé le groupe « ${name} ».` });
    return { id };
  },

  "POST groups/join": async ({ body }) => {
    const user = await requireUser();
    const gid = (await db().get(K.groupCode(String(body.code ?? "").trim()))) as string | null;
    if (!gid) fail(404, "Code d'invitation inconnu.");
    const exists = await db().hget(K.members(gid!), user.id);
    if (!exists) {
      await saveMember(gid!, newMember(user.id));
      await db().sadd(K.userGroups(user.id), gid!);
      await pushFeed(gid!, { kind: "groupe", text: `${user.username} a rejoint le groupe.` });
    }
    return { id: gid };
  },

  "POST groups/leave": async ({ body }) => {
    const user = await requireUser();
    const { group } = await requireMember(user, body.groupId);
    if (group.ownerId === user.id) fail(400, "Tu as créé ce groupe : supprime-le plutôt que de le quitter.");
    for (const c of await cardsOf(group.id)) {
      if (c.ownerId === user.id || c.subjectUserId === user.id) await deleteCard(group.id, c);
    }
    await db().hdel(K.members(group.id), user.id);
    await db().srem(K.userGroups(user.id), group.id);
    await forgetMember(group.id, user.id);
    await pushFeed(group.id, { kind: "groupe", text: `${user.username} a quitté le groupe.` });
    return { ok: true };
  },

  "POST groups/delete": async ({ body }) => {
    const user = await requireUser();
    const { group } = await requireMember(user, body.groupId);
    if (group.ownerId !== user.id) fail(403, "Seul·e le ou la créatrice du groupe peut le supprimer.");
    for (const c of await cardsOf(group.id)) await deleteCard(group.id, c);
    for (const m of await allMembers(group.id)) await db().srem(K.userGroups(m.userId), group.id);
    await db().del(K.group(group.id), K.members(group.id), K.cards(group.id), K.feed(group.id), K.trades(group.id), K.battles(group.id), K.groupCode(group.code), K.serial(group.id));
    await forgetGroup(group.id);
    return { ok: true };
  },

  // --- état complet d'un groupe -----------------------------------------------
  "GET state": async ({ req }) => {
    const user = await requireUser();
    const gid = req.nextUrl.searchParams.get("g") ?? "";
    const { group, member } = await requireMember(user, gid);
    const [members, cards, feed, tradesH, battles] = await Promise.all([
      allMembers(gid),
      cardsOf(gid),
      db().lrange(K.feed(gid), 0, 49) as Promise<FeedEvent[]>,
      db().hgetall(K.trades(gid)) as Promise<Record<string, Trade> | null>,
      db().lrange(K.battles(gid), 0, 29) as Promise<BattleRecord[]>,
    ]);
    const names = await usernames(members.map((m) => m.userId));
    const trades = Object.values(tradesH ?? {})
      .filter((t) => t.from === user.id || t.to === user.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 40);
    const isAdmin = group.ownerId === user.id;
    // Vie privée : une carte qui attend l'accord de la personne photographiée n'est visible que par elle et par son auteur.
    const shown = await visibleCards(socialCtx(), gid, user.id, cards).catch((e) => (console.error("social", e), cards));
    return {
      me: { id: user.id, username: user.username, isAdmin },
      group: { id: group.id, name: group.name, code: group.code, ownerId: group.ownerId },
      member,
      members: members.map((m) => ({ ...m, username: names[m.userId] ?? "Ancien joueur" })),
      // une carte signalée garde sa photo cachée pour tout le monde sauf l'admin
      cards: shown.map((c) => ({ ...c, photo: c.photo ? (c.reported && !isAdmin ? "hidden" : `/api/photo/${c.id}?g=${gid}`) : null })),
      feed,
      trades,
      battles: battles.filter((b) => b.a === user.id || b.b === user.id).slice(0, 15),
      bots: BOT_LEVELS,
    };
  },

  // --- capture -------------------------------------------------------------
  // Ouverture de l'appareil photo : délivre un jeton à usage unique que l'envoi devra présenter.
  "POST capture/start": async ({ body }) => {
    const user = await requireUser();
    const gid = String(body.groupId ?? "");
    await requireMember(user, gid);
    const ticket = newId("t") + Math.random().toString(36).slice(2, 12);
    const data: CaptureTicket = { uid: user.id, gid, at: Date.now() };
    await db().set(`capture:${ticket}`, data, { ex: Math.ceil(CAPTURE_MAX_AGE_MS / 1000) + 30 });
    return { ticket };
  },

  "POST capture": async ({ req }) => {
    const user = await requireUser();
    const form = await req.formData();
    const gid = String(form.get("groupId") ?? "");
    const { member } = await requireMember(user, gid);
    const subjectKind: SubjectKind = form.get("subjectKind") === "inconnu" ? "inconnu" : "pote";
    if (subjectKind === "pote" && form.get("consent") !== "oui") fail(400, "Il faut l'accord de ton pote.");
    if (subjectKind === "inconnu" && form.get("charter") !== "oui") fail(400, "Il faut accepter la charte de la chasse.");
    // Inconnu·e à qui on a demandé et qui a dit oui : la chasse (src/engagement) ne compte que ces cartes-là.
    const strangerConsent = subjectKind === "inconnu" && form.get("strangerConsent") === "oui";
    const file = form.get("photo");
    if (!(file instanceof Blob) || file.size === 0) fail(400, "Photo manquante.");
    if ((file as Blob).size > 6_000_000) fail(400, "Photo trop lourde (6 Mo max).");
    let nickname = String(form.get("nickname") ?? "").trim().slice(0, 24);
    if (!nickname && subjectKind === "pote") fail(400, "Donne le prénom ou le surnom de ton pote.");
    // Une personne inconnue n'est jamais reliée à un compte du groupe, quoi que dise le formulaire.
    const subjectUserId = subjectKind === "pote" ? String(form.get("subjectUserId") ?? "") || null : null;
    if (subjectUserId && !(await db().hget(K.members(gid), subjectUserId))) fail(400, "Ce joueur n'est pas dans le groupe.");
    // Vie privée (social) : la personne taguée peut avoir refusé toute capture. Vérifié avant de payer l'IA.
    await assertCaptureAllowed(socialCtx(), subjectUserId, user.id);
    // Limites personnelles (pellicule bonus, plafond du jour, même personne) avant de payer l'IA.
    const { useBonusFilm } = await economy().precheckCapture(gid, user.id, { personKey: personKeyOf({ subjectUserId, nickname, subjectKind }), nickname, baseFilms: member.films });
    const bytes = Buffer.from(await (file as Blob).arrayBuffer());
    // Anti-triche, avant de consommer quoi que ce soit : jeton de capture à usage unique, puis format du fichier.
    if (process.env.CAPTURE_STRICT !== "off") {
      const ticketId = String(form.get("ticket") ?? "");
      const ticket = ticketId ? ((await db().getdel(`capture:${ticketId}`)) as CaptureTicket | null) : null;
      const t = checkTicket(ticket, user.id, gid, Date.now());
      if ("message" in t) fail(400, t.message);
      const check = inspectLivePhoto(bytes);
      if ("reason" in check) {
        console.warn("[capture] fichier refusé", user.id, check.reason, check.detail);
        fail(422, PHOTO_CHECK_MESSAGE);
      }
    }
    const cap = Number(process.env.MAX_CARDS_PER_GROUP_PER_DAY || 60);
    const dayKey = K.daily(gid, today());
    const used = await db().incr(dayKey);
    await db().expire(dayKey, 60 * 60 * 30);
    if (used > cap) fail(429, `Le groupe a atteint sa limite de ${cap} cartes aujourd'hui.`);

    const mimeType = (file as Blob).type || "image/jpeg";
    // Le ton suit le choix de la personne photographiée. Sans compte identifié : ton par défaut.
    // Personne inconnue : jamais de roast ni de « Sans pitié » (subjectUserId est déjà vide pour elle).
    const subject = subjectUserId ? await getJSON<User>(K.user(subjectUserId)) : null;
    const tone: Tone = subject?.roast === "sans_pitie" ? "sans_pitie" : "noir";
    const { analysis, source, model } = await analyzePhoto(bytes.toString("base64"), mimeType, tone, subjectKind);
    if (analysis.refused) {
      await db().decr(dayKey);
      fail(422, `Pas de carte pour cette photo : ${analysis.refusalReason || "elle ne respecte pas les règles du jeu."}`);
    }

    if (!nickname) nickname = analysis.title.slice(0, 24);
    const cid = newId("c");
    const seed = Math.floor(Math.random() * 2 ** 31);
    const rand = rng(seed);
    // Garanties anti-malchance et quotas de cartes très rares du groupe (économie).
    const { rarity, notifications: rarityNotes } = await economy().resolveRarity(gid, user.id, rollRarity(analysis.aura, rand));
    const holo = rand() < 0.06;
    let photo: string | null = null;
    try {
      photo = await savePhoto(`photos/${gid}/${cid}.jpg`, bytes, mimeType);
    } catch (e) {
      console.error("upload photo", e);
    }
    let card: Card = {
      id: cid,
      groupId: gid,
      ownerId: user.id,
      creatorId: user.id,
      subjectUserId,
      subjectKind,
      ...(strangerConsent ? { strangerConsent: true } : {}),
      nickname,
      title: analysis.title.slice(0, 40),
      type: analysis.type,
      rarity,
      holo,
      stats: buildCardStats(analysis, rarity, rand),
      abilities: buildAbilities(analysis, rarity),
      flavor: analysis.flavor,
      traits: analysis.traits,
      lore: analysis.lore,
      quote: analysis.quote,
      weakness: analysis.weakness,
      momentTags: analysis.momentTags,
      serial: await db().incr(K.serial(gid)),
      xp: 0,
      wins: 0,
      losses: 0,
      photo,
      reported: false,
      aiSource: source,
      createdAt: Date.now(),
      tags: normalizeTags(analysis.tags),
      look: analysis.look ?? "",
    };
    // Collections partagées : anti-doublon avant l'enregistrement, progression et récompenses après.
    // Protégé : un souci dans le module ne doit jamais faire échouer une capture.
    const col = await collections().catch(() => null);
    if (col) card = await col.prepareCard(gid, card).catch(() => card);
    await db().set(K.card(cid), card);
    await db().zadd(K.cards(gid), { score: card.createdAt, member: cid });
    const films = useBonusFilm ? member.films : member.films - 1;
    await saveMember(gid, { ...member, films, filmsAt: member.films >= FILM_MAX ? Date.now() : member.filmsAt, captures: member.captures + 1, coins: member.coins + 5 });

    // À partir d'ici la carte existe : chaque module réagit, et aucun ne peut plus faire échouer la capture.
    const safe = async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch (e) {
        console.error(`[capture] ${label}`, e);
        return null;
      }
    };
    // Vie privée (social) : si la personne taguée veut valider ses cartes, celle-ci reste cachée du groupe en attendant.
    const pendingConsent = (await safe("social", () => afterCapture(socialCtx(), card)))?.pending ?? false;
    const rar = rarityOf(rarity).label;
    if (pendingConsent) {
      await pushFeed(gid, { kind: "capture", text: `${user.username} a capturé quelqu'un du groupe. La carte reste cachée tant que cette personne ne l'a pas validée.` });
      await safe("alerte accord", () =>
        notify(gid, subjectUserId!, "accord", `${user.username} t'a mis·e en carte. Elle reste cachée tant que tu ne l'as pas validée : à toi de voir si tu assumes.`, { cardId: cid, url: appLink(gid, "qg/vie-privee") }),
      );
    } else {
      await pushFeed(gid, { kind: "capture", cardId: cid, text: `${user.username} a capturé ${subjectKind === "inconnu" ? "un·e inconnu·e" : nickname}, « ${card.title} » (${rar}${holo ? ", holo" : ""}).` });
    }
    const eco = await safe("économie", () => economy().onCapture(gid, user.id, card, { useBonusFilm, username: user.username }));
    const hunt = await safe("chasse", () => engagement().onCapture(gid, user.id, user.username, card));
    const collectionNotes: CollectionsNote[] = (col && (await safe<{ notes: CollectionsNote[] }>("collections", () => col.sync(gid, card)))?.notes) || [];
    return {
      card: { ...card, photo: photo ? `/api/photo/${cid}?g=${gid}` : null, ...(pendingConsent ? { pendingConsent: true } : {}) },
      model,
      pendingConsent,
      progression: { notifications: [...rarityNotes, ...(eco?.notifications ?? [])], coins: eco?.coinsPaid ?? 0 },
      engagement: hunt,
      collections: collectionNotes,
    };
  },

  // --- photo privée ----------------------------------------------------------
  "GET photo": async ({ req, path }) => {
    const user = await requireUser();
    const gid = req.nextUrl.searchParams.get("g") ?? "";
    const { group } = await requireMember(user, gid);
    const card = await getCard(gid, path[1]);
    if (!card.photo) fail(404, "Pas de photo.");
    if (card.reported && group.ownerId !== user.id) fail(403, "Photo masquée après signalement.");
    if (![card.creatorId, card.subjectUserId].includes(user.id) && (await pendingCardIds(socialCtx(), gid)).has(card.id)) fail(403, "Cette carte attend l'accord de la personne photographiée.");
    const res = await readPhoto(card.photo!);
    if (!res) fail(404, "Photo introuvable.");
    return new Response(res!.body, {
      headers: { "content-type": res!.contentType, "cache-control": "private, max-age=3600" },
    });
  },

  // --- actions sur une carte -----------------------------------------------------
  "POST cards": async ({ body, path }) => {
    const user = await requireUser();
    const { group, member } = await requireMember(user, body.groupId);
    const card = await getCard(group.id, path[1]);
    const action = String(body.action ?? "");
    switch (action) {
      case "delete": {
        if (!canDelete(card, user, group)) fail(403, "Seuls la personne photographiée, le créateur, le propriétaire ou l'admin peuvent supprimer cette carte.");
        await deleteCard(group.id, card);
        await pushFeed(group.id, { kind: "suppression", text: `La carte de ${card.nickname} a été retirée du jeu.` });
        return { ok: true };
      }
      case "report": {
        await db().set(K.card(card.id), { ...card, reported: true });
        await pushFeed(group.id, { kind: "signalement", text: `Une carte a été signalée : sa photo est masquée en attendant l'admin.` });
        return { ok: true };
      }
      case "unreport": {
        if (group.ownerId !== user.id) fail(403, "Réservé à l'admin du groupe.");
        await db().set(K.card(card.id), { ...card, reported: false });
        return { ok: true };
      }
      case "rename": {
        if (![card.ownerId, card.creatorId, card.subjectUserId].includes(user.id)) fail(403, "Pas ta carte.");
        const nickname = String(body.nickname ?? "").trim().slice(0, 24);
        if (!nickname) fail(400, "Nom vide.");
        await db().set(K.card(card.id), { ...card, nickname });
        return { ok: true };
      }
      case "train": {
        if (card.ownerId !== user.id) fail(403, "Tu ne peux entraîner que tes cartes.");
        const lvl = levelFromXp(card.xp);
        if (lvl >= MAX_LEVEL) fail(400, "Niveau maximum atteint.");
        const cost = TRAIN_COST(lvl);
        if (member.coins < cost) fail(400, `Il te faut ${cost} jetons.`);
        await saveMember(group.id, { ...member, coins: member.coins - cost });
        const next = { ...card, xp: card.xp + TRAIN_XP };
        await db().set(K.card(card.id), next);
        if (levelFromXp(next.xp) > lvl) await pushFeed(group.id, { kind: "niveau", cardId: card.id, text: `${card.nickname} passe niveau ${levelFromXp(next.xp)} grâce à ${user.username}.` });
        return { ok: true };
      }
      default:
        fail(400, "Action inconnue.");
    }
  },

  // --- équipe, bonus quotidien ------------------------------------------------
  "POST team": async ({ body }) => {
    const user = await requireUser();
    const { group, member } = await requireMember(user, body.groupId);
    const ids: string[] = Array.isArray(body.cardIds) ? body.cardIds.slice(0, 3).map(String) : [];
    for (const id of ids) {
      const c = await getCard(group.id, id);
      if (c.ownerId !== user.id) fail(403, "Ton équipe ne peut contenir que tes cartes.");
    }
    await saveMember(group.id, { ...member, team: [...new Set(ids)] });
    return { ok: true };
  },

  "POST daily": async ({ body }) => {
    const user = await requireUser();
    const { group, member } = await requireMember(user, body.groupId);
    if (member.lastDaily === today()) fail(400, "Bonus déjà récupéré aujourd'hui. Reviens demain !");
    await saveMember(group.id, { ...member, lastDaily: today(), coins: member.coins + 50 });
    const eco = await economy().checkin(group.id, user.id).catch(ecoSafe);
    return { coins: 50 + (eco?.coinsPaid ?? 0), progression: eco };
  },

  // --- combats ----------------------------------------------------------------
  "POST battle": async ({ body }) => {
    const user = await requireUser();
    const { group, member } = await requireMember(user, body.groupId);
    const myIds: string[] = (Array.isArray(body.cardIds) ? body.cardIds : member.team).slice(0, 3);
    if (!myIds.length) fail(400, "Choisis au moins une carte pour ton équipe.");
    const mine: Card[] = [];
    for (const id of myIds) {
      const c = await getCard(group.id, id);
      if (c.ownerId !== user.id) fail(403, "Tu ne peux combattre qu'avec tes cartes.");
      mine.push(c);
    }
    const seed = Math.floor(Math.random() * 2 ** 31);
    const opponent = String(body.opponent ?? "");
    let theirs: any[];
    let oppMember: Member | null = null;
    let reward: number;
    if (opponent.startsWith("bot:")) {
      const level = BOT_LEVELS.find((l) => l.id === opponent.slice(4)) ?? BOT_LEVELS[0];
      theirs = botTeam(level, seed + 1);
      reward = level.reward;
    } else {
      if (opponent === user.id) fail(400, "Tu ne peux pas te combattre toi-même.");
      const raw = (await db().hget(K.members(group.id), opponent)) as Member | null;
      if (!raw) fail(404, "Adversaire introuvable.");
      oppMember = refreshMember(raw!);
      const all = (await cardsOf(group.id)).filter((c) => c.ownerId === opponent);
      let team = oppMember.team.map((id) => all.find((c) => c.id === id)).filter(Boolean) as Card[];
      if (!team.length) team = all.sort((a, b) => b.stats.atk + b.stats.pv - (a.stats.atk + a.stats.pv)).slice(0, 3);
      if (!team.length) fail(400, "Cet adversaire n'a encore aucune carte.");
      theirs = team;
      reward = 30;
    }
    const teamA = mine.map(battleCard);
    const teamB = theirs.map((c) => ("rarity" in c ? battleCard(c) : { ...c, rarity: "commune" }));
    const result = simulateBattle(teamA, teamB, seed);
    const won = result.winner === 0;
    let delta = 0;
    if (oppMember) {
      const e = eloUpdate(member.elo, oppMember.elo, won);
      delta = e.delta;
      await saveMember(group.id, { ...oppMember, elo: e.b, wins: oppMember.wins + (won ? 0 : 1), losses: oppMember.losses + (won ? 1 : 0), coins: oppMember.coins + (won ? 5 : 15) });
      for (const c of theirs as Card[]) await db().set(K.card(c.id), { ...c, xp: c.xp + (won ? 10 : 25), wins: c.wins + (won ? 0 : 1), losses: c.losses + (won ? 1 : 0) });
    }
    const coins = won ? reward : Math.round(reward / 3);
    await saveMember(group.id, { ...member, elo: member.elo + delta, wins: member.wins + (won ? 1 : 0), losses: member.losses + (won ? 0 : 1), coins: member.coins + coins });
    for (const c of mine) await db().set(K.card(c.id), { ...c, xp: c.xp + (won ? 30 : 12), wins: c.wins + (won ? 1 : 0), losses: c.losses + (won ? 0 : 1) });
    const record: BattleRecord = { id: newId("b"), at: Date.now(), a: user.id, b: opponent, teamA, teamB, seed, winner: result.winner, delta, reward: coins };
    await db().lpush(K.battles(group.id), record);
    await db().ltrim(K.battles(group.id), 0, 199);
    const eco = await economy().onBattle(group.id, user.id, record.id, won, !!oppMember).catch(ecoSafe);
    if (oppMember) {
      const names = await usernames([opponent]);
      await pushFeed(group.id, { kind: "combat", text: `${user.username} a ${won ? "battu" : "perdu contre"} ${names[opponent] ?? "un joueur"} (${delta >= 0 ? "+" : ""}${delta} pts).` });
    }
    return { record, coins, progression: eco };
  },

  // --- échanges ----------------------------------------------------------------
  "POST trades": async ({ body, path }) => {
    const user = await requireUser();
    const { group, member } = await requireMember(user, body.groupId);
    const tid = path[1];
    if (!tid) {
      // nouvelle proposition
      const to = String(body.to ?? "");
      if (to === user.id) fail(400, "Choisis un autre joueur.");
      const toRaw = (await db().hget(K.members(group.id), to)) as Member | null;
      if (!toRaw) fail(404, "Joueur introuvable.");
      const give: string[] = (body.give ?? []).map(String).slice(0, 5);
      const take: string[] = (body.take ?? []).map(String).slice(0, 5);
      const coinsGive = Math.max(0, Math.floor(Number(body.coinsGive) || 0));
      const coinsTake = Math.max(0, Math.floor(Number(body.coinsTake) || 0));
      if (!give.length && !take.length) fail(400, "Un échange doit contenir au moins une carte.");
      for (const id of give) if ((await getCard(group.id, id)).ownerId !== user.id) fail(403, "Tu proposes une carte qui n'est pas à toi.");
      for (const id of take) if ((await getCard(group.id, id)).ownerId !== to) fail(403, "Tu demandes une carte qui n'est pas à ce joueur.");
      if (coinsGive > member.coins) fail(400, "Tu n'as pas assez de jetons.");
      const trade: Trade = { id: newId("t"), from: user.id, to, give, take, coinsGive, coinsTake, message: String(body.message ?? "").slice(0, 140), status: "pending", createdAt: Date.now() };
      await db().hset(K.trades(group.id), { [trade.id]: trade });
      await notify(group.id, to, "echange", `${user.username} te propose un échange. Va voir ce que ça vaut avant de dire oui.`, { url: appLink(group.id, "qg/echanges") }).catch((e) => console.error("alerte échange", e));
      return { trade };
    }
    const trade = (await db().hget(K.trades(group.id), tid)) as Trade | null;
    if (!trade || trade.status !== "pending") fail(404, "Échange introuvable ou déjà traité.");
    const action = String(body.action ?? "");
    const close = (status: Trade["status"]) => db().hset(K.trades(group.id), { [tid]: { ...trade!, status, resolvedAt: Date.now() } });
    if (action === "cancel") {
      if (trade!.from !== user.id) fail(403, "Ce n'est pas ton échange.");
      await close("cancelled");
      return { ok: true };
    }
    if (trade!.to !== user.id) fail(403, "Cet échange ne t'est pas adressé.");
    if (action === "decline") {
      await close("declined");
      return { ok: true };
    }
    if (action !== "accept") fail(400, "Action inconnue.");
    // verrou : un échange ne peut être accepté qu'une fois, même en cas de double-clic ou de deux appareils
    const lockKey = `lock:trade:${tid}`;
    if (!(await db().set(lockKey, user.id, { nx: true, ex: 30 }))) fail(409, "Cet échange est déjà en cours de traitement.");
    const fresh = (await db().hget(K.trades(group.id), tid)) as Trade | null;
    if (!fresh || fresh.status !== "pending") fail(409, "Échange déjà traité.");
    // tout revérifier au moment d'accepter
    const fromRaw = (await db().hget(K.members(group.id), trade!.from)) as Member | null;
    if (!fromRaw) {
      await close("failed");
      fail(400, "L'autre joueur a quitté le groupe.");
    }
    const fromMember = refreshMember(fromRaw!);
    const give = await Promise.all(trade!.give.map((id) => getJSON<Card>(K.card(id))));
    const take = await Promise.all(trade!.take.map((id) => getJSON<Card>(K.card(id))));
    const valid =
      give.every((c) => c && c.ownerId === trade!.from) &&
      take.every((c) => c && c.ownerId === user.id) &&
      fromMember.coins >= trade!.coinsGive &&
      member.coins >= trade!.coinsTake;
    if (!valid) {
      await close("failed");
      fail(409, "L'échange n'est plus possible : une carte ou des jetons ont changé de main.");
    }
    for (const c of give as Card[]) await db().set(K.card(c.id), { ...c, ownerId: user.id });
    for (const c of take as Card[]) await db().set(K.card(c.id), { ...c, ownerId: trade!.from });
    const net = trade!.coinsGive - trade!.coinsTake;
    await saveMember(group.id, {
      ...fromMember,
      coins: fromMember.coins - net,
      trades: fromMember.trades + 1,
      team: fromMember.team.filter((id) => !trade!.give.includes(id)),
    });
    await saveMember(group.id, { ...member, coins: member.coins + net, trades: member.trades + 1, team: member.team.filter((id) => !trade!.take.includes(id)) });
    await close("accepted");
    await Promise.all([economy().onTrade(group.id, trade!.from, tid), economy().onTrade(group.id, user.id, tid)]).catch(ecoSafe);
    const names = await usernames([trade!.from]);
    await pushFeed(group.id, {
      kind: "echange",
      text: `${names[trade!.from] ?? "Un joueur"} et ${user.username} ont échangé ${[...(give as Card[]), ...(take as Card[])].map((c) => c.nickname).join(", ")}.`,
    });
    return { ok: true };
  },
};

// ---------------------------------------------------------------------------

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const key = `${req.method} ${path.length > 1 && ["photo", "cards", "trades"].includes(path[0]) ? path[0] : path.join("/")}`;
  const fn = routes[key];
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    let body: any = {};
    if (req.method === "POST" && req.headers.get("content-type")?.includes("application/json")) body = await req.json().catch(() => ({}));
    const out = await fn({ req, path, body });
    if (out instanceof Response) return out;
    return NextResponse.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError || e instanceof EconomyError || e instanceof SocialError) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée (Upstash Redis dans Vercel).", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
