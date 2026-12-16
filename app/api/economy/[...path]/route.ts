import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { currentUserId } from "@/lib/auth";
import { K, redis } from "@/lib/db";
import { economy, EconomyError } from "@/src/economy";

// Routes de l'économie & progression (module src/economy).
// Plus spécifique que app/api/[...path], donc prioritaire pour /api/economy/*.

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();

type Ctx = { uid: string; gid: string; username: string; body: any };

const routes: Record<string, (c: Ctx) => Promise<unknown>> = {
  "GET state": ({ gid, uid }) => economy().state(gid, uid),
  "GET leaderboard": ({ gid }) => economy().leaderboard(gid),
  "POST checkin": ({ gid, uid }) => economy().checkin(gid, uid),
  "POST quests/claim": ({ gid, uid, body }) => economy().claimQuest(gid, uid, String(body.questId ?? "")),
  "POST quests/reroll": ({ gid, uid, body }) => economy().rerollQuest(gid, uid, String(body.questId ?? "")),
  "POST season/claim": ({ gid, uid, body }) => economy().claimSeasonTier(gid, uid, Number(body.tier)),
  "POST films/buy": ({ gid, uid }) => economy().buyFilm(gid, uid),
  "POST cards/fuse": ({ gid, uid, body, username }) =>
    economy().fuse(gid, uid, Array.isArray(body.cardIds) ? body.cardIds.map(String) : [], username),
  "POST cards/evolve": ({ gid, uid, body, username }) => economy().evolve(gid, uid, String(body.cardId ?? ""), username),
  "POST cards/recycle": ({ gid, uid, body }) => economy().recycle(gid, uid, String(body.cardId ?? "")),
  "POST title": ({ gid, uid, body }) => economy().setTitle(gid, uid, body.title ? String(body.title) : null),
};

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const fn = routes[`${req.method} ${path.join("/")}`];
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    const uid = await currentUserId();
    if (!uid) return NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 });
    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const gid = String(req.nextUrl.searchParams.get("g") ?? body.groupId ?? "");
    const [member, user] = await Promise.all([redis().hget(K.members(gid), uid), redis().get(K.user(uid))]);
    if (!gid || !member) return NextResponse.json({ error: "Tu ne fais pas partie de ce groupe." }, { status: 403 });
    const username = (user as { username?: string } | null)?.username ?? "Quelqu'un";
    const out = await fn({ uid, gid, username, body });
    // Après une action, on renvoie l'état à jour pour que l'écran se rafraîchisse d'un coup.
    if (req.method === "POST") return NextResponse.json({ ...(out as object), state: await economy().state(gid, uid) });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof EconomyError) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée.", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error("économie", e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
