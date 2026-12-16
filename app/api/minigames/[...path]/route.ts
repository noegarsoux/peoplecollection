import { NextRequest, NextResponse } from "next/server";
import { currentUserId } from "@/lib/auth";
import { K, redis } from "@/lib/db";
import { readPhoto } from "@/lib/photos";
import { wireModules } from "@/lib/wiring";
import { GameError, minigames } from "@/src/minigames";

// L'Arrière-salle : mini-jeux, paris et tournois. Toutes les routes vivent sous /api/minigames/*
// et passent avant la route générale de la base. Règles et clés Redis : src/minigames/README.md.

export const runtime = "nodejs";
export const maxDuration = 30;

// Relie la salle à l'économie (XP, quêtes, succès) et aux alertes : voir lib/wiring.ts.
wireModules();

type Call = { gid: string; uid: string; body: any; query: URLSearchParams; rest: string[] };
type Handler = (c: Call) => Promise<unknown>;

const game = () => minigames();

const routes: Record<string, Handler> = {
  // --- la salle -------------------------------------------------------------
  "GET state": (c) => game().state(c.gid, c.uid),
  "GET live": (c) => game().live(c.gid, c.uid),
  "GET badge": (c) => game().badge(c.gid, c.uid),
  "GET pool": (c) => game().pool(c.gid),
  "GET boards": (c) => game().boards(c.gid),
  "POST prefs": (c) => game().setPrefs(c.gid, c.uid, c.body),

  // --- Quitte ou double -------------------------------------------------------
  "POST hl/start": (c) => game().hlStart(c.gid, c.uid, c.body.daily === true),
  "POST hl/guess": (c) => game().hlGuess(c.gid, c.uid, String(c.body.runId ?? ""), c.body.guess),
  "POST hl/cash": (c) => game().hlCash(c.gid, c.uid, String(c.body.runId ?? "")),

  // --- quiz -------------------------------------------------------------------
  "POST quiz/start": (c) => game().quizStart(c.gid, c.uid, c.body.mode),
  "POST quiz/clue": (c) => game().quizClue(c.gid, c.uid, String(c.body.runId ?? "")),
  "POST quiz/answer": (c) => game().quizAnswer(c.gid, c.uid, String(c.body.runId ?? ""), typeof c.body.choice === "string" ? c.body.choice : null),
  // Photo d'un suspect du Portrait-robot : l'adresse ne dit pas de quelle carte il s'agit.
  "GET photo": async (c) => {
    const path = await game().quizPhoto(c.gid, c.uid, c.query.get("run") ?? "", Number(c.query.get("q") ?? -1));
    const res = await readPhoto(path);
    if (!res) throw new GameError(404, "Photo introuvable.");
    return new Response(res.body, { headers: { "content-type": res.contentType, "cache-control": "private, max-age=600" } });
  },

  // --- Le Ring ----------------------------------------------------------------
  "GET fights": (c) => game().fight(c.gid, c.uid, c.rest[0] ?? ""),
  "POST fights/express": (c) => game().expressFight(c.gid, c.uid),
  "POST fights/bet": (c) => game().placeBet(c.gid, c.uid, String(c.body.fightId ?? ""), c.body.side, c.body.stake),

  // --- L'Arène ----------------------------------------------------------------
  "POST arena/start": (c) => game().arenaStart(c.gid, c.uid),
  "POST arena/pick": (c) => game().arenaPick(c.gid, c.uid, c.body.cardId),
  "POST arena/fight": (c) => game().arenaFight(c.gid, c.uid, c.body.lineup),
  "POST arena/abandon": (c) => game().arenaAbandon(c.gid, c.uid),

  // --- Le Tournoi -------------------------------------------------------------
  "GET tournaments": (c) => game().tournament(c.gid, c.uid, c.rest[0] ?? ""),
  "POST tournaments": (c) => game().tournamentCreate(c.gid, c.uid, c.body),
  "POST tournaments/join": (c) => game().tournamentJoin(c.gid, c.uid, String(c.body.id ?? "")),
  "POST tournaments/leave": (c) => game().tournamentLeave(c.gid, c.uid, String(c.body.id ?? "")),
  "POST tournaments/start": (c) => game().tournamentStart(c.gid, c.uid, String(c.body.id ?? "")),
  "POST tournaments/cancel": (c) => game().tournamentCancel(c.gid, c.uid, String(c.body.id ?? "")),
  "POST tournaments/pick": (c) => game().tournamentPick(c.gid, c.uid, String(c.body.id ?? ""), c.body.cardId),

  // --- duels sur un téléphone ---------------------------------------------------
  "POST duel/finish": (c) => game().duelFinish(c.gid, c.uid, c.body),
};

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  // « GET fights/x12 » et « GET tournaments/t34 » portent un identifiant en fin de chemin.
  const withId = req.method === "GET" && path.length === 2 && (path[0] === "fights" || path[0] === "tournaments");
  const fn = routes[`${req.method} ${withId ? path[0] : path.join("/")}`];
  if (!fn) return NextResponse.json({ error: "Route inconnue." }, { status: 404 });
  try {
    const uid = await currentUserId();
    if (!uid) throw new GameError(401, "Connecte-toi d'abord.");
    let body: any = {};
    if (req.method === "POST" && req.headers.get("content-type")?.includes("application/json")) body = (await req.json().catch(() => ({}))) ?? {};
    if (typeof body !== "object" || Array.isArray(body)) body = {};
    const query = req.nextUrl.searchParams;
    const gid = String(body.groupId ?? query.get("g") ?? "");
    if (!gid) throw new GameError(400, "Groupe manquant.");
    if (!(await redis().hget(K.members(gid), uid))) throw new GameError(403, "Tu ne fais pas partie de ce groupe.");
    const out = await fn({ gid, uid, body, query, rest: withId ? path.slice(1) : [] });
    if (out instanceof Response) return out;
    // L'heure du serveur accompagne chaque réponse : les chronos du navigateur se calent dessus.
    return NextResponse.json({ now: Date.now(), ...((out as object) ?? { ok: true }) });
  } catch (e) {
    if (e instanceof GameError) return NextResponse.json({ error: e.message }, { status: e.status });
    if ((e as Error).message === "DB_NOT_CONFIGURED")
      return NextResponse.json({ error: "La base de données n'est pas encore branchée (Upstash Redis dans Vercel).", code: "DB_NOT_CONFIGURED" }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Erreur serveur, réessaie." }, { status: 500 });
  }
}

export { handle as GET, handle as POST };
