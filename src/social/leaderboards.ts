import { RARITIES, collectionScore, rarityIndex, rarityOf } from "@/lib/game";
import { allMembers, cardsOf, tradesOf, usernames } from "./base";
import type { SocialCtx } from "./ctx";
import { fail } from "./errors";
import { S } from "./keys";
import { getPrivacyMany, pendingCardIds } from "./privacy";
import type { Leaderboard, LeaderboardEntry, LeaderboardMetric, LeaderboardPeriod } from "./types";
import { DAY } from "./util";

export const METRICS: Record<LeaderboardMetric, { title: string; unit: string; periods: LeaderboardPeriod[] }> = {
  collection: { title: "Collectionneur·ses", unit: "pts", periods: ["all"] },
  size: { title: "Plus grosses collections", unit: "cartes", periods: ["all"] },
  rare: { title: "Chasseurs de raretés", unit: `cartes ${rarityOf("epique").label} et plus`, periods: ["all"] },
  captures: { title: "Paparazzi", unit: "captures", periods: ["all", "week"] },
  trades: { title: "Rois du troc", unit: "échanges", periods: ["all", "week"] },
  elo: { title: "Arène", unit: "ELO", periods: ["all"] },
  star: { title: "Stars du groupe", unit: "cartes", periods: ["all", "week"] },
  party: { title: "Bêtes de soirée", unit: "pts", periods: ["all"] },
};

/** Classe des scores ; les ex aequo partagent le même rang. */
export function rank(scores: { userId: string; score: number; detail?: string }[], names: Record<string, string>): LeaderboardEntry[] {
  const sorted = [...scores].sort((a, b) => b.score - a.score || (names[a.userId] ?? "").localeCompare(names[b.userId] ?? ""));
  let prev = Number.NaN;
  let r = 0;
  return sorted.map((s, i) => {
    if (s.score !== prev) r = i + 1;
    prev = s.score;
    return { rank: r, userId: s.userId, username: names[s.userId] ?? "Ancien joueur", score: s.score, detail: s.detail };
  });
}

export async function leaderboard(
  ctx: SocialCtx,
  gid: string,
  viewerId: string,
  metric: LeaderboardMetric,
  period: LeaderboardPeriod = "all",
  limit = 20,
): Promise<Leaderboard> {
  const meta = METRICS[metric];
  if (!meta) fail("invalid", "Classement inconnu.");
  if (!meta.periods.includes(period)) period = "all";
  const since = period === "week" ? ctx.now() - 7 * DAY : 0;
  const members = await allMembers(ctx, gid);
  const ids = members.map((m) => m.userId);
  const scores = new Map<string, { score: number; detail?: string }>(ids.map((id) => [id, { score: 0 }]));

  if (metric === "elo") {
    for (const m of members) scores.set(m.userId, { score: m.elo, detail: `${m.wins} V · ${m.losses} D` });
  } else if (metric === "party") {
    for (const { member, score } of await ctx.kv.zrevrange(S.partyPoints(gid), 0, -1)) if (scores.has(member)) scores.set(member, { score });
  } else if (metric === "trades" && period === "all") {
    for (const m of members) scores.set(m.userId, { score: m.trades });
  } else if (metric === "trades") {
    for (const t of await tradesOf(ctx, gid)) {
      if (t.status !== "accepted" || (t.resolvedAt ?? 0) < since) continue;
      for (const u of [t.from, t.to]) if (scores.has(u)) scores.get(u)!.score++;
    }
  } else {
    const pending = await pendingCardIds(ctx, gid);
    const cards = (await cardsOf(ctx, gid)).filter((c) => !pending.has(c.id));
    if (metric === "size" || metric === "rare") {
      for (const id of ids) {
        const mine = cards.filter((c) => c.ownerId === id);
        const rare = mine.filter((c) => rarityIndex(c.rarity) >= 3);
        const best = mine.reduce((b, c) => Math.max(b, rarityIndex(c.rarity)), -1);
        scores.set(
          id,
          metric === "size"
            ? { score: mine.length, detail: `${mine.filter((c) => c.holo).length} holo` }
            : { score: rare.length, detail: best >= 0 ? `meilleure : ${RARITIES[best].label}` : undefined },
        );
      }
    } else if (metric === "collection") {
      for (const id of ids) {
        const mine = cards.filter((c) => c.ownerId === id);
        scores.set(id, { score: collectionScore(mine), detail: `${mine.length} cartes` });
      }
    } else if (metric === "captures") {
      if (period === "all") for (const m of members) scores.set(m.userId, { score: m.captures });
      else for (const c of cards) if (c.createdAt >= since && scores.has(c.creatorId)) scores.get(c.creatorId)!.score++;
    } else if (metric === "star") {
      const privacy = await getPrivacyMany(ctx, ids);
      for (const c of cards) {
        const s = c.subjectUserId;
        if (!s || !scores.has(s) || c.createdAt < since) continue;
        scores.get(s)!.score++;
      }
      for (const id of ids) if (!privacy[id].showInStarBoard) scores.delete(id);
    }
  }

  const names = await usernames(ctx, ids);
  const all = rank(
    [...scores.entries()].map(([userId, v]) => ({ userId, ...v })),
    names,
  );
  return {
    metric,
    period,
    title: meta.title,
    unit: meta.unit,
    entries: all.slice(0, limit),
    me: all.find((e) => e.userId === viewerId) ?? null,
  };
}
