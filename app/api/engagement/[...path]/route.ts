import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { currentUserId } from "@/lib/auth";
import { K, redis } from "@/lib/db";
import { engagement, EngagementError } from "@/src/engagement";

// Routes de la couche d'engagement (module src/engagement).
// Plus spécifique que app/api/[...path], donc prioritaire pour /api/engagement/*.

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();

type Ctx = { uid: string; gid: string; username: string; body: any; q: URLSearchParams; path: string[] };

const routes: Record<string, (c: Ctx) => Promise<unknown>> = {
  "GET state": ({ gid, uid }) => engagement().state(gid, uid),
  "GET badge": ({ gid, uid }) => engagement().badge(gid, uid),
  "GET recap": ({ gid, q }) => engagement().recap(gid, q.get("day")),
  "GET votes": ({ gid, uid, q }) => engagement().votes(gid, uid, String(q.get("card") ?? "")),
  "POST vote": ({ gid, uid, username, body }) => engagement().vote(gid, uid, username, String(body.cardId ?? ""), body.emoji ? String(body.emoji) : null),
  "POST veto": ({ gid, uid, body }) => engagement().veto(gid, uid, String(body.cardId ?? ""), !!body.on),
  "POST bounties": ({ gid, uid, username, body }) => engagement().postBounty(gid, uid, username, body),
  "POST bounties/cancel": ({ gid, uid, body }) => engagement().cancelBounty(gid, uid, String(body.id ?? "")),
  "POST prefs": ({ gid, uid, body }) => engagement().setPrefs(gid, uid, body),
  "POST inbox/read": ({ gid, uid }) => engagement().markRead(gid, uid),
  "POST push/subscribe": ({ uid, body }) => engagement().subscribePush(uid, body.subscription),
  "POST push/unsubscribe": ({ uid, body }) => engagement().unsubscribePush(uid, String(body.endpoint ?? "")),
};

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const fn = routes[`${req.method} ${path.join("/")}`];
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    const uid = await currentUserId();
    if (!uid) return NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 });
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const q = req.nextUrl.searchParams;
    const gid = String(q.get("g") ?? body.groupId ?? "");
    const [member, user] = await Promise.all([redis().hget(K.members(gid), uid), redis().get(K.user(uid))]);
    if (!gid || !member) return NextResponse.json({ error: "Tu ne fais pas partie de ce groupe." }, { status: 403 });
    const username = (user as { username?: string } | null)?.username ?? "Quelqu'un";
    return NextResponse.json((await fn({ uid, gid, username, body, q, path })) ?? { ok: true });
  } catch (e) {
    if (e instanceof EngagementError) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée.", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error("engagement", e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
