"use client";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/components/ui";
import { SocBoards } from "@/src/social/ui/SocBoards";
import { SocCollections } from "@/src/social/ui/SocCollections";
import { SocFeed } from "@/src/social/ui/SocFeed";
import { SocMarket } from "@/src/social/ui/SocMarket";
import { SocParties } from "@/src/social/ui/SocParties";
import { SocPrivacy } from "@/src/social/ui/SocPrivacy";
import { type GroupState, HubContext, type HubCtx, type Me, SocError, SocLoading, messageOf, statusOf } from "@/src/social/ui/SocShared";
import "@/src/social/ui/hub.css";

type Tab = "fil" | "collections" | "classements" | "marche" | "soirees" | "vie-privee";
const TABS: { id: Tab; label: string; emoji: string }[] = [
  { id: "fil", label: "Fil", emoji: "📰" },
  { id: "collections", label: "Collections", emoji: "🗂️" },
  { id: "classements", label: "Classements", emoji: "🏆" },
  { id: "marche", label: "Marché", emoji: "🛒" },
  { id: "soirees", label: "Soirées", emoji: "🪩" },
  { id: "vie-privee", label: "Vie privée", emoji: "🛡️" },
];

export default function SocialPage() {
  return (
    <Suspense fallback={<SocLoading />}>
      <SocialHub />
    </Suspense>
  );
}

function SocialHub() {
  const router = useRouter();
  const params = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [boot, setBoot] = useState<"loading" | "anon" | "ready" | "error">("loading");
  const [bootError, setBootError] = useState("");
  const [state, setState] = useState<GroupState | null>(null);
  const [announce, setAnnounce] = useState("");
  const announceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tabParam = params.get("tab") as Tab | null;
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? tabParam! : "fil";
  const gParam = params.get("g") ?? "";
  const gid = me ? (me.groups.some((g) => g.id === gParam) ? gParam : (me.groups[0]?.id ?? "")) : "";

  const go = useCallback(
    (next: { g?: string; tab?: Tab }) => {
      const q = new URLSearchParams();
      q.set("g", next.g ?? gid);
      q.set("tab", next.tab ?? tab);
      router.replace(`/social?${q.toString()}`, { scroll: false });
    },
    [router, gid, tab],
  );

  const errorText = useCallback((e: unknown) => {
    if (statusOf(e) === 401) setBoot("anon");
    return messageOf(e);
  }, []);

  const notify = useCallback((msg: string) => {
    setAnnounce(msg);
    if (announceTimer.current) clearTimeout(announceTimer.current);
    announceTimer.current = setTimeout(() => setAnnounce(""), 4000);
  }, []);

  useEffect(() => {
    api<Me>("me")
      .then((m) => {
        setMe(m);
        setBoot("ready");
      })
      .catch((e) => {
        if (statusOf(e) === 401) setBoot("anon");
        else {
          setBootError(messageOf(e));
          setBoot("error");
        }
      });
  }, []);

  const reloadState = useCallback(async () => {
    if (!gid) return;
    try {
      const s = await api<GroupState>(`state?g=${encodeURIComponent(gid)}`);
      setState(s);
    } catch (e) {
      errorText(e);
    }
  }, [gid, errorText]);

  useEffect(() => {
    setState(null);
    reloadState();
  }, [reloadState]);

  const hub = useMemo<HubCtx | null>(
    () => (me && gid ? { gid, me: me.user, state, reloadState, notify, errorText } : null),
    [me, gid, state, reloadState, notify, errorText],
  );

  const pendingTrades = state ? state.trades.filter((t) => t.to === me?.user.id && t.status === "pending").length : 0;

  if (boot === "loading") return <SocLoading label="On ouvre le QG…" />;

  if (boot === "anon")
    return (
      <div className="soc-gate">
        <span className="soc-gate-emoji" aria-hidden="true">
          🔐
        </span>
        <h1>Connecte-toi d&apos;abord</h1>
        <p className="muted">Le QG social est réservé aux membres d&apos;un groupe. Connecte-toi ou crée ton compte en 20 secondes.</p>
        <a className="btn" href="/">
          Se connecter
        </a>
      </div>
    );

  if (boot === "error")
    return (
      <div className="soc-gate">
        <SocError message={bootError} onRetry={() => window.location.reload()} />
        <a className="btn ghost" href="/">
          Retour au jeu
        </a>
      </div>
    );

  if (!me || !hub)
    return (
      <div className="soc-gate">
        <span className="soc-gate-emoji" aria-hidden="true">
          👯
        </span>
        <h1>Pas encore de groupe</h1>
        <p className="muted">Crée un groupe ou rejoins celui de tes potes avec un code d&apos;invitation, puis reviens ici.</p>
        <a className="btn" href="/">
          Créer ou rejoindre un groupe
        </a>
      </div>
    );

  return (
    <HubContext.Provider value={hub}>
      <div className="soc-hub">
        <header className="top soc-top">
          <div className="top-inner">
            <div className="row" style={{ gap: 10 }}>
              <a href="/" className="soc-back" aria-label="Retour au jeu">
                ←
              </a>
              <span className="brand">Le QG</span>
            </div>
            <label className="soc-sr" htmlFor="soc-group">
              Groupe
            </label>
            <select id="soc-group" value={gid} onChange={(e) => go({ g: e.target.value })}>
              {me.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <nav className="soc-tabs" role="tablist" aria-label="Sections du QG">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`soc-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="soc-panel"
                className="soc-tab"
                onClick={() => go({ tab: t.id })}
              >
                <span aria-hidden="true">{t.emoji}</span> {t.label}
                {t.id === "marche" && pendingTrades > 0 && (
                  <span className="soc-tab-badge" aria-label={`${pendingTrades} proposition(s) en attente`}>
                    {pendingTrades}
                  </span>
                )}
              </button>
            ))}
          </nav>
        </header>
        <main id="soc-panel" role="tabpanel" aria-labelledby={`soc-tab-${tab}`} className="soc-main">
          <div className="soc-announce" aria-live="polite" role="status">
            {announce && <div className="ok">{announce}</div>}
          </div>
          {tab === "fil" && <SocFeed key={gid} />}
          {tab === "collections" && <SocCollections key={gid} />}
          {tab === "classements" && <SocBoards key={gid} />}
          {tab === "marche" && <SocMarket key={gid} />}
          {tab === "soirees" && <SocParties key={gid} />}
          {tab === "vie-privee" && <SocPrivacy key={gid} />}
        </main>
      </div>
    </HubContext.Provider>
  );
}
