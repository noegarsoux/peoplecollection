import { NextRequest, NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { K, redis } from "@/lib/db";
import { homeSummary } from "@/lib/home";
import { wireModules } from "@/lib/wiring";

// Résumé pour la navigation : pastilles des onglets et tuiles de l'onglet Quêtes (voir lib/home.ts).
// Route statique, donc prioritaire sur app/api/[...path] pour /api/home.

export const runtime = "nodejs";

wireModules();

export async function GET(req: NextRequest) {
  try {
    const uid = await currentUserId();
    if (!uid) return NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 });
    const gid = req.nextUrl.searchParams.get("g") ?? "";
    if (!gid || !(await redis().hget(K.members(gid), uid))) return NextResponse.json({ error: "Tu ne fais pas partie de ce groupe." }, { status: 403 });
    return NextResponse.json(await homeSummary(gid, uid), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée (Upstash Redis dans Vercel).", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}
