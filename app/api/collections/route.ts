import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { currentUserId } from "@/lib/auth";
import { redis, K } from "@/lib/db";
import { collections } from "@/src/collections";
import { collectionView, goalView, RULES } from "@/src/collections/view";

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();

// GET /api/collections?g={groupId} : collections partagées + objectifs de la semaine.
// Verse au passage les récompenses dues (idempotent), ce qui rattrape aussi les anciennes cartes.
export async function GET(req: NextRequest) {
  try {
    const uid = await currentUserId();
    if (!uid) return NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 });
    const gid = req.nextUrl.searchParams.get("g") ?? "";
    if (!gid || !(await redis().hget(K.members(gid), uid))) return NextResponse.json({ error: "Tu ne fais pas partie de ce groupe." }, { status: 403 });
    const svc = await collections();
    const { collections: cols, goals, notes } = await svc.sync(gid);
    const ids = new Set<string>();
    for (const c of cols) {
      for (const e of c.entries) ids.add(e.capturerId);
      for (const m of c.missingMembers) ids.add(m);
    }
    for (const g of goals) for (const e of g.entries) ids.add(e.capturerId);
    const users = ids.size ? ((await redis().mget(...[...ids].map(K.user))) as ({ id: string; username: string } | null)[]) : [];
    const names = Object.fromEntries(users.filter(Boolean).map((u) => [u!.id, u!.username]));
    return NextResponse.json({
      collections: cols.filter((c) => c.state === "ouverte").map((c) => collectionView(c, uid, names)),
      soon: cols.filter((c) => c.state === "en_vue").map((c) => collectionView(c, uid, names)),
      goals: goals.map((g) => goalView(g, uid, names)),
      notes,
      rules: RULES,
    });
  } catch (e) {
    if ((e as Error).message === "DB_NOT_CONFIGURED") return NextResponse.json({ error: "La base de données n'est pas encore branchée." }, { status: 503 });
    console.error("[collections]", e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}
