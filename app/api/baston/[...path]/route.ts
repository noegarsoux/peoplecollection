import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { redis } from "@/lib/db";
import { currentUserId } from "@/lib/auth";
import { BattleError } from "@/src/battle/engine";
import {
  HttpError,
  type RedisLike,
  acceptMatch,
  act,
  createMatch,
  declineMatch,
  forfeit,
  getMatch,
  listMatches,
} from "@/src/battle/server/matches";

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();
export const dynamic = "force-dynamic";

type Handler = (ctx: { db: RedisLike; uid: string; body: any; query: URLSearchParams }) => Promise<unknown>;

// Routes fines : toute la logique vit dans src/battle/server/matches.ts.
const routes: Record<string, Handler> = {
  "POST create": ({ db, uid, body }) => createMatch(db, uid, body),
  "POST accept": ({ db, uid, body }) => acceptMatch(db, uid, body),
  "POST decline": ({ db, uid, body }) => declineMatch(db, uid, body),
  "POST act": ({ db, uid, body }) => act(db, uid, body),
  "POST forfeit": ({ db, uid, body }) => forfeit(db, uid, body),
  "GET match": ({ db, uid, query }) => getMatch(db, uid, { id: query.get("id") ?? "", since: Number(query.get("since")) || 0 }),
  "GET list": ({ db, uid, query }) => listMatches(db, uid, { groupId: query.get("groupId") ?? "" }),
};

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const fn = routes[`${req.method} ${path.join("/")}`];
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    const uid = await currentUserId();
    if (!uid) throw new HttpError(401, "Connecte-toi d'abord.");
    let body: any = {};
    if (req.method === "POST" && req.headers.get("content-type")?.includes("application/json")) body = await req.json().catch(() => ({}));
    const db = redis() as unknown as RedisLike;
    const out = await fn({ db, uid, body, query: req.nextUrl.searchParams });
    return NextResponse.json(out ?? { ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof BattleError) return NextResponse.json({ error: e.message }, { status: 400 });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée (Upstash Redis dans Vercel).", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
