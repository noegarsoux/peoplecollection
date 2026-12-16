import { ImageResponse } from "next/og";
import { NextRequest, NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { K, redis } from "@/lib/db";
import { engagement } from "@/src/engagement";

// Image du récap de soirée (1080 × 1350, format story/post), à partager depuis l'app.
// Aucune photo dessus : seulement des pseudos, des titres de cartes et des chiffres.

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ error: "Connecte-toi d'abord." }, { status: 401 });
  const gid = String(req.nextUrl.searchParams.get("g") ?? "");
  if (!gid || !(await redis().hget(K.members(gid), uid))) return NextResponse.json({ error: "Tu ne fais pas partie de ce groupe." }, { status: 403 });
  const r = await engagement().recap(gid, req.nextUrl.searchParams.get("day"));
  const date = new Date(`${r.day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#140a0a", color: "#fff8f3", padding: 70, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 30, letterSpacing: 4, color: "#ff3b2f", fontWeight: 800 }}>PEOPLE COLLECTION · {r.group.toUpperCase()}</div>
        <div style={{ display: "flex", fontSize: 58, fontWeight: 900, lineHeight: 1.05, marginTop: 16 }}>{r.title}</div>
        <div style={{ display: "flex", fontSize: 34, color: "#c9b2ad", marginTop: 10 }}>Nuit du {date}{r.live ? " · en cours" : ""}</div>
        <div style={{ display: "flex", gap: 24, marginTop: 34 }}>
          {[
            [r.captures, "captures"],
            [r.people, "victimes"],
            [r.hunters, "chasseurs"],
          ].map(([n, l]) => (
            <div key={String(l)} style={{ display: "flex", flexDirection: "column", flex: 1, background: "#2a1a18", borderRadius: 28, padding: "16px 24px" }}>
              <div style={{ display: "flex", fontSize: 60, fontWeight: 900, color: "#ffd400" }}>{n}</div>
              <div style={{ display: "flex", fontSize: 30, color: "#c9b2ad" }}>{l}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 30, flex: 1, overflow: "hidden" }}>
          {r.empty ? (
            <div style={{ display: "flex", fontSize: 40, lineHeight: 1.3 }}>{r.empty}</div>
          ) : (
            r.awards.slice(0, 4).map((a, i) => (
              <div key={a.id} style={{ display: "flex", gap: 22, alignItems: "center", background: "#22130f", border: "3px solid #3a2321", borderRadius: 26, padding: "16px 22px" }}>
                <div style={{ display: "flex", width: 76, height: 76, borderRadius: 38, background: "#ff3b2f", color: "#fff", fontSize: 40, fontWeight: 900, alignItems: "center", justifyContent: "center" }}>{i + 1}</div>
                <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
                  <div style={{ display: "flex", fontSize: 26, color: "#ff8a7a", fontWeight: 800 }}>{a.title.toUpperCase()}</div>
                  <div style={{ display: "flex", fontSize: 36, fontWeight: 900 }}>{a.who}</div>
                  <div style={{ display: "flex", fontSize: 24, color: "#c9b2ad", lineHeight: 1.3 }}>{a.line}</div>
                </div>
              </div>
            ))
          )}
        </div>
        <div style={{ display: "flex", fontSize: 26, color: "#8c7570", marginTop: 20 }}>Toutes les captures ont été faites avec l'accord des victimes. Les victimes vont bien.</div>
      </div>
    ),
    // Pas d'emoji : leur rendu dépend d'un CDN externe, et l'image ne doit jamais échouer.
    { width: 1080, height: 1350, headers: { "cache-control": "private, no-store" } },
  );
}
