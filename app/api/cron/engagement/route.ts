import { NextRequest, NextResponse } from "next/server";
import { wireModules } from "@/lib/wiring";
import { engagement } from "@/src/engagement";

// Appelée par Vercel Cron (voir vercel.json) : « série en danger » le soir, « récap prêt » à midi.
// Vercel envoie `Authorization: Bearer $CRON_SECRET` quand la variable CRON_SECRET existe.

export const runtime = "nodejs";

// Relie les modules entre eux (voir lib/wiring.ts).
wireModules();
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
  const job = req.nextUrl.searchParams.get("job") === "noon" ? "noon" : "evening";
  return NextResponse.json(await engagement().cron(job));
}
