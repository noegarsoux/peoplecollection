/**
 * Résumé « quoi de neuf pour moi » : une seule requête pour les pastilles de la navigation
 * et les tuiles de l'onglet Quêtes, au lieu d'une requête par module.
 *
 * Chaque bloc vient d'un module différent et est protégé : si l'un tombe, les autres restent.
 * Volontairement léger (une douzaine de commandes Redis) car l'app le redemande régulièrement.
 */
import { K, redis } from "./db";
import { listMatches } from "@/src/battle/server/matches";
import type { RedisLike } from "@/src/battle/server/store";
import { economy } from "@/src/economy";
import { engagement } from "@/src/engagement";
import { minigames } from "@/src/minigames";
import { socialCtx } from "@/src/social";
import { S } from "@/src/social/keys";
import { statusOf } from "@/src/social/parties";
import type { Party } from "@/src/social/types";

export type HomeSummary = {
  /** Économie : niveau et récompenses à récupérer. */
  progression: { level: number; pct: number; questsReady: number; questsOpen: number; seasonReady: number; seasonName: string; eclats: number; soiree: boolean } | null;
  /** Chasse : série et alertes non lues. */
  hunt: { unread: number; streak: number; streakDanger: boolean; wantedMe: boolean } | null;
  /** Combat : défis reçus et matchs où c'est à moi de jouer. */
  battle: { incoming: number; myTurn: number } | null;
  /** Social : soirée en cours ou prochaine, cartes qui attendent mon accord, propositions d'échange reçues. */
  party: { id: string; name: string; status: "live" | "scheduled"; startsAt: number; endsAt: number } | null;
  consent: number;
  trades: number;
  /** Mini-jeux : parties offertes qui restent aujourd'hui (défi du jour, entrée à l'Arène), et direct en cours (combat express, tournoi). */
  minigames: { free: number; live: boolean } | null;
};

const part = async <T,>(label: string, fn: () => Promise<T>): Promise<T | null> => {
  try {
    return await fn();
  } catch (e) {
    console.error(`[résumé] ${label}`, e);
    return null;
  }
};

export async function homeSummary(gid: string, uid: string): Promise<HomeSummary> {
  const now = Date.now();
  const [eco, hunt, battle, party, consent, trades, games] = await Promise.all([
    part("économie", async () => {
      const v = await economy().state(gid, uid);
      const quests = [...v.quests.daily, ...v.quests.weekly];
      return {
        level: v.level.level,
        pct: Math.max(0, Math.min(1, v.level.ratio)),
        questsReady: quests.filter((q) => q.progress >= q.target && !q.claimed).length,
        questsOpen: quests.filter((q) => q.progress < q.target).length,
        seasonReady: v.season.tiers.filter((t) => t.unlocked && !t.claimed).length,
        seasonName: v.season.name,
        eclats: v.eclats,
        soiree: v.soiree,
      };
    }),
    part("chasse", () => engagement().badge(gid, uid)),
    part("combat", async () => {
      const l = await listMatches(redis() as unknown as RedisLike, uid, { groupId: gid });
      return { incoming: l.incoming.length, myTurn: l.active.filter((m) => m.status === "active" && m.yourTurn).length };
    }),
    part("soirées", async () => {
      const ctx = socialCtx();
      const ids = (await ctx.kv.zrevrange(S.parties(gid), 0, 5)).map((x) => x.member);
      if (!ids.length) return null;
      const all = ((await ctx.kv.mget<Party>(ids.map(S.party))).filter(Boolean) as Party[]).map((p) => ({ p, status: statusOf(p, now) }));
      const pick = all.find((x) => x.status === "live") ?? all.filter((x) => x.status === "scheduled").sort((a, b) => a.p.startsAt - b.p.startsAt)[0];
      return pick ? { id: pick.p.id, name: pick.p.name, status: pick.status as "live" | "scheduled", startsAt: pick.p.startsAt, endsAt: pick.p.endsAt } : null;
    }),
    part("accords", async () => {
      const pending = await socialCtx().kv.hgetall<{ subjectUserId: string }>(S.pending(gid));
      return Object.values(pending).filter((x) => x?.subjectUserId === uid).length;
    }),
    part("échanges", async () => {
      const all = ((await redis().hgetall(K.trades(gid))) as Record<string, { to: string; status: string }> | null) ?? {};
      return Object.values(all).filter((t) => t.to === uid && t.status === "pending").length;
    }),
    part("mini-jeux", () => minigames().badge(gid, uid)),
  ]);
  return { progression: eco, hunt, battle, party, consent: consent ?? 0, trades: trades ?? 0, minigames: games };
}
