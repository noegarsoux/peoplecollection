import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { currentUserId } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";
import { getViewer, requireMember } from "@/src/social/base";
import type { SocialCtx } from "@/src/social/ctx";
import { SocialError, fail } from "@/src/social/errors";
import { addComment, deleteComment, feed, pruneSocialFeed, toggleReaction } from "@/src/social/feed";
import { METRICS, leaderboard } from "@/src/social/leaderboards";
import { cardHistory, closeListing, counterTrade, createListing, expireTrades, listListings, offerOnListing } from "@/src/social/market";
import {
  addFlashChallenge,
  createParty,
  editionsOf,
  endParty,
  extendParty,
  joinParty,
  judgeFlash,
  leaveParty,
  listParties,
  partyState,
  submitFlash,
} from "@/src/social/parties";
import {
  answerConsent,
  claimCard,
  claimDelete,
  claimHidePhoto,
  claimPhotoPath,
  createClaimLink,
  getPrivacy,
  myAppearances,
  setPrivacy,
  viewClaim,
} from "@/src/social/privacy";
import { collections, profile, rarest, setShowcase } from "@/src/social/profiles";
import { socialCtx } from "@/src/social/server";
import type { LeaderboardMetric, LeaderboardPeriod } from "@/src/social/types";

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();
export const maxDuration = 30;

type Ctx = { req: NextRequest; path: string[]; body: any; ctx: SocialCtx; q: URLSearchParams };

const viewer = async (ctx: SocialCtx) => getViewer(ctx, await currentUserId());
const member = async (c: Ctx, gid: string) => {
  const v = await viewer(c.ctx);
  return { v, ...(await requireMember(c.ctx, v, gid)) };
};

/**
 * Routes du module social. La clé est « MÉTHODE chemin », les segments
 * dynamiques sont notés « : » (ex. « GET parties/: »).
 */
const routes: Record<string, (c: Ctx) => Promise<unknown>> = {
  // --- fil -----------------------------------------------------------------
  "GET feed": async (c) => {
    const gid = c.q.get("g") ?? "";
    const { v } = await member(c, gid);
    if (Math.random() < 0.05) await pruneSocialFeed(c.ctx, gid);
    return { items: await feed(c.ctx, gid, v.id) };
  },
  "POST feed/:/react": async (c) => {
    const { v } = await member(c, c.body.groupId);
    return toggleReaction(c.ctx, v, c.body.groupId, c.path[1], c.body.emoji);
  },
  "POST feed/:/comment": async (c) => {
    const { v } = await member(c, c.body.groupId);
    return { comment: await addComment(c.ctx, v, c.body.groupId, c.path[1], c.body.text) };
  },
  "POST feed/:/uncomment": async (c) => {
    const { v, isAdmin } = await member(c, c.body.groupId);
    return deleteComment(c.ctx, v, c.body.groupId, c.path[1], String(c.body.commentId ?? ""), isAdmin);
  },

  // --- classements -----------------------------------------------------------
  "GET leaderboards": async (c) => {
    const gid = c.q.get("g") ?? "";
    const { v } = await member(c, gid);
    const metric = c.q.get("metric") as LeaderboardMetric | null;
    const period = (c.q.get("period") as LeaderboardPeriod) || "all";
    if (metric) return { board: await leaderboard(c.ctx, gid, v.id, metric, period) };
    const all = await Promise.all((Object.keys(METRICS) as LeaderboardMetric[]).map((m) => leaderboard(c.ctx, gid, v.id, m, period, 5)));
    return { boards: all, metrics: METRICS };
  },

  // --- collections ---------------------------------------------------------------
  "GET collections": async (c) => ({ members: await collections(c.ctx, await viewer(c.ctx), c.q.get("g") ?? "") }),
  "GET profiles/:": async (c) => profile(c.ctx, await viewer(c.ctx), c.q.get("g") ?? "", c.path[1]),
  "POST showcase": async (c) => setShowcase(c.ctx, await viewer(c.ctx), String(c.body.groupId ?? ""), c.body.cardIds),
  "GET rarest": async (c) => rarest(c.ctx, await viewer(c.ctx), c.q.get("g") ?? "", { minRarity: c.q.get("min"), limit: Number(c.q.get("limit")) || 24 }),

  // --- marché ----------------------------------------------------------------
  "GET market": async (c) => {
    const gid = c.q.get("g") ?? "";
    await member(c, gid);
    await expireTrades(c.ctx, gid);
    return { listings: await listListings(c.ctx, gid) };
  },
  "POST market": async (c) => ({ listing: await createListing(c.ctx, await viewer(c.ctx), c.body) }),
  "POST market/:/close": async (c) => {
    const { v, isAdmin } = await member(c, c.body.groupId);
    return closeListing(c.ctx, v, c.body.groupId, c.path[1], isAdmin);
  },
  "POST market/:/offer": async (c) => ({ trade: await offerOnListing(c.ctx, await viewer(c.ctx), { ...c.body, listingId: c.path[1] }) }),
  "POST trades/:/counter": async (c) => ({ trade: await counterTrade(c.ctx, await viewer(c.ctx), { ...c.body, tradeId: c.path[1] }) }),
  "GET cards/:/history": async (c) => {
    const gid = c.q.get("g") ?? "";
    await member(c, gid);
    return { history: await cardHistory(c.ctx, gid, c.path[1]) };
  },
  "GET editions": async (c) => {
    const gid = c.q.get("g") ?? "";
    await member(c, gid);
    return { editions: await editionsOf(c.ctx, gid) };
  },

  // --- soirées -----------------------------------------------------------------
  "GET parties": async (c) => {
    const gid = c.q.get("g") ?? "";
    await member(c, gid);
    return { parties: await listParties(c.ctx, gid) };
  },
  "POST parties": async (c) => ({ party: await createParty(c.ctx, await viewer(c.ctx), c.body) }),
  "POST parties/join": async (c) => joinParty(c.ctx, await viewer(c.ctx), c.body),
  "GET parties/:": async (c) => partyState(c.ctx, await viewer(c.ctx), c.path[1]),
  "POST parties/:/leave": async (c) => leaveParty(c.ctx, await viewer(c.ctx), c.path[1]),
  "POST parties/:/end": async (c) => ({ party: await endParty(c.ctx, await viewer(c.ctx), c.path[1]) }),
  "POST parties/:/extend": async (c) => ({ party: await extendParty(c.ctx, await viewer(c.ctx), c.path[1], c.body.hours) }),
  "POST parties/:/flash": async (c) => ({ challenge: await addFlashChallenge(c.ctx, await viewer(c.ctx), c.path[1], c.body) }),
  "POST parties/:/submit": async (c) => submitFlash(c.ctx, await viewer(c.ctx), c.path[1], String(c.body.challengeId ?? ""), String(c.body.cardId ?? "")),
  "POST parties/:/judge": async (c) =>
    judgeFlash(c.ctx, await viewer(c.ctx), c.path[1], String(c.body.challengeId ?? ""), String(c.body.userId ?? ""), c.body.approve === true),

  // --- vie privée ----------------------------------------------------------------
  "GET privacy": async (c) => {
    const v = await viewer(c.ctx);
    return { settings: await getPrivacy(c.ctx, v.id), appearances: await myAppearances(c.ctx, v) };
  },
  "POST privacy": async (c) => ({ settings: await setPrivacy(c.ctx, (await viewer(c.ctx)).id, c.body) }),
  "POST consent/:": async (c) => answerConsent(c.ctx, await viewer(c.ctx), String(c.body.groupId ?? ""), c.path[1], c.body.approve === true),
  "POST claims": async (c) => createClaimLink(c.ctx, await viewer(c.ctx), String(c.body.groupId ?? ""), String(c.body.cardId ?? "")),
  // Les routes suivantes sont publiques : le jeton secret du lien fait office de preuve.
  "GET claims/:": async (c) => viewClaim(c.ctx, c.path[1]),
  "GET claims/:/photo": async (c) => {
    const path = await claimPhotoPath(c.ctx, c.path[1]);
    const res = await readPhoto(path);
    if (!res) fail("not_found", "Photo introuvable.");
    return new Response(res!.body, { headers: { "content-type": res!.contentType, "cache-control": "private, no-store" } });
  },
  "POST claims/:/delete": async (c) => claimDelete(c.ctx, c.path[1]),
  "POST claims/:/hide": async (c) => claimHidePhoto(c.ctx, c.path[1]),
  "POST claims/:/claim": async (c) => claimCard(c.ctx, await viewer(c.ctx), c.path[1]),
};

/** Trouve la route : segments fixes d'abord, puis « : » pour un identifiant. */
function match(method: string, path: string[]) {
  const exact = routes[`${method} ${path.join("/")}`];
  if (exact) return exact;
  const pattern = path.map((seg, i) => (i === 1 ? ":" : seg)).join("/");
  return routes[`${method} ${pattern}`];
}

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const fn = match(req.method, path);
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    let body: any = {};
    if (req.method === "POST" && req.headers.get("content-type")?.includes("application/json")) body = await req.json().catch(() => ({}));
    const out = await fn({ req, path, body, ctx: socialCtx(), q: req.nextUrl.searchParams });
    if (out instanceof Response) return out;
    return NextResponse.json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof SocialError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée (Upstash Redis dans Vercel).", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
