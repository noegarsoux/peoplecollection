/**
 * Traduit un appel à l'API du jeu en événements. Pur : aucune dépendance au navigateur.
 *
 * Les formes de réponses viennent de `app/api/[...path]/route.ts`. Si une route change,
 * c'est ici (et dans les tests) qu'il faut suivre.
 */
import type { CardLite, FeelEvent, MemberLite } from "../bus.ts";

type Json = Record<string, unknown>;

/** Identifiants de rareté, du plus courant au plus rare (contrat de lib/game.ts). */
export const RARITY_IDS = ["commune", "peu-commune", "rare", "epique", "legendaire", "mythique"] as const;

export const rankOf = (rarity: unknown): number => Math.max(0, RARITY_IDS.indexOf(String(rarity) as (typeof RARITY_IDS)[number]));

/** Ce que le module retient d'un appel à l'autre. */
export interface NetMemory {
  meId: string;
  groupId: string;
  /** Captures du joueur dans ce groupe (-1 : inconnu). */
  captures: number;
}

export const freshMemory = (): NetMemory => ({ meId: "", groupId: "", captures: -1 });

export interface Seen {
  method: string;
  /** Chemin après /api/, sans barre finale : "me", "state", "cards/c_123"… */
  path: string;
  /** Corps JSON envoyé, s'il y en avait un. */
  body?: Json | null;
  status: number;
  json?: Json | null;
}

const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});

export function cardLite(raw: unknown): CardLite {
  const c = obj(raw);
  return { id: str(c.id), nickname: str(c.nickname), title: str(c.title) || undefined, rarity: str(c.rarity) || "commune", rank: rankOf(c.rarity), holo: !!c.holo };
}

export function memberLite(raw: unknown): MemberLite {
  const m = obj(raw);
  return { coins: num(m.coins), films: num(m.films), captures: num(m.captures), wins: num(m.wins), losses: num(m.losses), trades: num(m.trades) };
}

/** Les appels qui nous intéressent. Les autres ne sont même pas regardés. */
export function interesting(method: string, path: string): boolean {
  const head = path.split("/")[0];
  if (method === "GET") return path === "me" || path === "state";
  if (method !== "POST") return false;
  return ["capture", "daily", "battle", "trades", "cards", "auth", "groups"].includes(head) && path !== "capture/start";
}

/** Vrai si l'appel change l'état du groupe : il faudra relire le prochain `state`. */
export function mutates(method: string, path: string): boolean {
  return method === "POST" && interesting(method, path) && !path.startsWith("auth/");
}

export function interpret(s: Seen, mem: NetMemory): FeelEvent[] {
  const ok = s.status >= 200 && s.status < 300;
  const json = obj(s.json);
  const [head, sub] = s.path.split("/");
  const out: FeelEvent[] = [];

  if (s.method === "GET" && s.path === "me") {
    if (ok && json.user) {
      const user = obj(json.user);
      mem.meId = str(user.id);
      out.push({ type: "boot", who: "user", username: str(user.username), groups: Array.isArray(json.groups) ? json.groups.length : 0 });
    } else if (s.status === 401) out.push({ type: "boot", who: "anon" });
    else if (s.status === 503 && json.code === "DB_NOT_CONFIGURED") out.push({ type: "boot", who: "nodb" });
    return out;
  }

  if (s.method === "GET" && s.path === "state") {
    if (!ok || !json.member) return out;
    const member = memberLite(json.member);
    const me = obj(json.me);
    const group = obj(json.group);
    if (str(me.id)) mem.meId = str(me.id);
    mem.groupId = str(group.id);
    mem.captures = member.captures;
    const cards = Array.isArray(json.cards) ? (json.cards as Json[]) : [];
    out.push({ type: "state", member, groupId: mem.groupId, groupCards: cards.length, myCards: cards.filter((c) => c && c.ownerId === mem.meId).length });
    return out;
  }

  if (s.method !== "POST") return out;

  switch (head) {
    case "capture": {
      if (sub) break;
      if (ok && json.card) {
        const first = mem.captures === 0;
        if (mem.captures >= 0) mem.captures += 1;
        out.push({ type: "capture.ok", card: cardLite(json.card), first });
      } else {
        const reason = s.status === 429 ? "film" : s.status === 422 ? "refus" : s.status === 0 ? "reseau" : "autre";
        out.push({ type: "capture.fail", status: s.status, reason, message: str(json.error) || undefined });
      }
      break;
    }
    case "daily":
      if (ok) out.push({ type: "daily.ok", coins: num(json.coins, 50) });
      break;
    case "battle":
      if (ok && json.record) {
        const r = obj(json.record);
        // L'attaquant (celui qui lance le combat) est toujours le côté 0.
        out.push({ type: "battle.ok", won: r.winner === 0, draw: false, delta: num(r.delta), reward: num(json.coins, num(r.reward)) });
      }
      break;
    case "trades":
      if (!ok) break;
      if (!sub) out.push({ type: "trade", action: "propose" });
      else {
        const a = str(obj(s.body).action);
        if (a === "accept" || a === "decline" || a === "cancel") out.push({ type: "trade", action: a });
      }
      break;
    case "cards": {
      if (!ok || !sub) break;
      const a = str(obj(s.body).action);
      const known = ["train", "delete", "report", "unreport", "rename"] as const;
      out.push({ type: "card", action: (known as readonly string[]).includes(a) ? (a as (typeof known)[number]) : "autre" });
      break;
    }
    case "auth":
      if (sub === "register" || sub === "login" || sub === "logout") out.push({ type: "auth", action: sub, ok, message: ok ? undefined : str(json.error) || undefined });
      break;
    case "groups":
      if (ok) out.push({ type: "group", action: sub === "join" ? "join" : "create" });
      break;
  }
  return out;
}
