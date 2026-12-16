"use client";
import BattleHub from "@/src/battle/ui/BattleHub";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FILM_MAX,
  FILM_REGEN_MS,
  MAX_LEVEL,
  TRAIN_COST,
  TYPES,
  TYPE_INFO,
  beats,
  cardPower,
  collectionScore,
  levelFromXp,
  rarityIndex,
} from "@/lib/game";
import type { HomeSummary } from "@/lib/home";
import { CaptureResult, type CaptureOutcome } from "./CaptureResult";
import { HQ } from "./HQ";
import { LiveCamera, type Shot } from "./LiveCamera";
import { Quests } from "./Quests";
import { ToneOnboarding } from "./ToneChoice";
import { type HqSection, type Route, type Tab, parseHash, routeHash, todayKey } from "./nav";
import type { AppCard, Me, State } from "./types";
import { Abilities, Icon, Sheet, StatBars, TCard, api, timeAgo, type ClientCard } from "./ui";
import ProgressionSheet from "@/src/economy/ui/ProgressionSheet";
import HuntSheet from "@/src/engagement/ui/HuntSheet";
import VoteBar from "@/src/engagement/ui/VoteBar";
import { ENGAGEMENT } from "@/src/engagement/config";
import { SharedCollections } from "@/src/collections/ui/SharedCollections";

// La carte des écrans est dans components/nav.ts : cinq onglets, et le QG a ses sections.
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "collection", label: "Collection", icon: Icon.cards },
  { id: "combat", label: "Combat", icon: Icon.fight },
  { id: "capturer", label: "Photo", icon: Icon.camera },
  { id: "quetes", label: "Quêtes", icon: Icon.quest },
  { id: "qg", label: "QG", icon: Icon.group },
];

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [boot, setBoot] = useState<"loading" | "anon" | "ready" | "nodb">("loading");
  const [gid, setGid] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [state, setState] = useState<State | null>(null);
  const [home, setHome] = useState<HomeSummary | null>(null);
  const [route, setRoute] = useState<Route>({ tab: "collection" });
  const [hqSection, setHqSection] = useState<HqSection>("fil");
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [toast, setToast] = useState<string>("");
  const [sheet, setSheet] = useState<"" | "progression" | "hunt">("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gidRef = useRef(gid);
  gidRef.current = gid;
  const homeAt = useRef(0);

  const loadMe = useCallback(async () => {
    try {
      const m = await api<Me>("me");
      setMe(m);
      setBoot("ready");
      // Groupe courant : celui déjà ouvert, sinon celui de l'adresse (?g=, liens des alertes), sinon le dernier utilisé.
      const has = (id: string | null | undefined) => (id && m.groups.some((x) => x.id === id) ? id : null);
      const fromUrl = new URLSearchParams(location.search).get("g");
      setGid((g) => has(g) ?? has(fromUrl) ?? has(localStorage.getItem("pc_group")) ?? m.groups[0]?.id ?? "");
    } catch (e: any) {
      setBoot(e.code === "DB_NOT_CONFIGURED" ? "nodb" : "anon");
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!gid) return;
    try {
      const s = await api<State>(`state?g=${gid}`);
      if (gidRef.current === gid) setState(s);
    } catch (e: any) {
      if (e.status === 403) loadMe();
      if (e.status === 401) setBoot("anon");
    }
  }, [gid, loadMe]);
  // Résumé commun à tous les modules : pastilles des onglets et tuiles de l'onglet Quêtes.
  const loadHome = useCallback(async () => {
    if (!gid) return;
    homeAt.current = Date.now();
    try {
      const h = await api<HomeSummary>(`home?g=${gid}`);
      if (gidRef.current === gid) setHome(h);
    } catch {
      /* les pastilles attendront le prochain passage */
    }
  }, [gid]);
  // En changeant d'écran, on rafraîchit le résumé s'il a plus de quelques secondes : les tuiles et pastilles suivent sans attendre la minute.
  const freshenHome = useCallback(() => {
    if (Date.now() - homeAt.current > 8000) loadHome();
  }, [loadHome]);
  const refreshAll = useCallback(async () => {
    await Promise.all([refresh(), loadHome()]);
  }, [refresh, loadHome]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);
  useEffect(() => {
    if (!gid) return;
    localStorage.setItem("pc_group", gid);
    // Le groupe courant vit aussi dans l'adresse, pour que les liens internes (#qg/echanges…) restent sur la même page.
    const url = new URL(location.href);
    if (url.searchParams.get("g") !== gid) {
      url.searchParams.set("g", gid);
      history.replaceState(null, "", url.pathname + url.search + url.hash);
    }
    setState(null);
    setHome(null);
    refreshAll();
    // Rien ne tourne quand l'app est en arrière-plan : chaque passage coûte des commandes Redis.
    const visible = () => document.visibilityState === "visible";
    const t1 = setInterval(() => visible() && refresh(), 20000);
    const t2 = setInterval(() => visible() && loadHome(), 60000);
    const onVisible = () => visible() && refreshAll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [gid, refresh, loadHome, refreshAll]);
  // Ancien lien des alertes push : /?g=<groupe>&hunt=1 ouvrait la chasse.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("hunt") && me) {
      setSheet("hunt");
      q.delete("hunt");
      const rest = q.toString();
      history.replaceState(null, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    }
  }, [me]);
  // L'écran courant vit dans le hash : #combat, #qg/echanges… (voir components/nav.ts).
  useEffect(() => {
    const fromHash = () => {
      const r = parseHash(location.hash);
      if (!r) return;
      setRoute(r);
      if (r.section) setHqSection(r.section);
      freshenHome();
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [freshenHome]);
  const go = useCallback((r: Route) => {
    setRoute(r);
    if (r.section) setHqSection(r.section);
    history.replaceState(null, "", location.pathname + location.search + routeHash(r));
    window.scrollTo({ top: 0 });
    freshenHome();
  }, [freshenHome]);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3800);
  }, []);
  const open = useCallback((id: string) => setOpenCard(id), []);

  if (boot === "loading") return <div className="loader" style={{ minHeight: "100dvh" }}><div className="spin" /></div>;
  if (boot === "nodb")
    return (
      <main className="stack">
        <h1>Presque prêt</h1>
        <p>La base de données n'est pas encore branchée. Dans Vercel, ouvre le projet, onglet Storage, et connecte une base Upstash for Redis, puis redéploie.</p>
      </main>
    );
  if (boot === "anon" || !me) return <Landing onDone={loadMe} />;
  if (!me.user.toneAccepted) return <ToneOnboarding onDone={loadMe} />;
  if (!me.groups.length || !gid || adding)
    return <GroupGate me={me} onDone={(id) => { setAdding(false); setGid(id); loadMe(); }} onBack={adding && gid ? () => setAdding(false) : undefined} />;

  const card = state?.cards.find((c) => c.id === openCard);
  const tab = route.tab;
  const section = route.section ?? hqSection;
  const incomingTrades = state ? state.trades.filter((t) => t.to === state.me.id && t.status === "pending").length : 0;
  // Pastilles : ce qui attend le joueur dans chaque onglet.
  const badges: Partial<Record<Tab, number>> = {
    combat: (home?.battle?.incoming ?? 0) + (home?.battle?.myTurn ?? 0),
    quetes: (home?.progression?.questsReady ?? 0) + (home?.progression?.seasonReady ?? 0) + (home?.hunt?.unread ?? 0),
    qg: incomingTrades + (home?.consent ?? 0),
  };
  const streak = home?.hunt?.streak ?? 0;
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <div className="row top-left">
            <span className="brand">People</span>
            <select value={gid} onChange={(e) => (e.target.value === "+" ? setAdding(true) : setGid(e.target.value))} aria-label="Groupe">
              {me.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              <option value="+">+ Nouveau groupe</option>
            </select>
          </div>
          {state && (
            <div className="pills">
              <button type="button" className="pill" onClick={() => setSheet("progression")} aria-label={`${state.member.coins} jetons. Ouvrir la progression`}>
                {Icon.coin}{state.member.coins}
              </button>
              <button type="button" className="pill" onClick={() => go({ tab: "capturer" })} aria-label={`Pellicule : ${state.member.films} photos sur ${FILM_MAX}. Prendre une photo`}>
                {Icon.film}{state.member.films}/{FILM_MAX}
              </button>
              <button type="button" className={`pill${home?.hunt?.streakDanger ? " warn" : ""}`} onClick={() => setSheet("hunt")} aria-label={`Série de ${streak} jour${streak > 1 ? "s" : ""}${home?.hunt?.streakDanger ? ", en danger aujourd'hui" : ""}. Ouvrir la chasse`}>
                {Icon.flame}{streak}
              </button>
            </div>
          )}
        </div>
      </header>
      <main>
        {!state ? (
          <div className="loader"><div className="spin" /><p className="muted">Chargement du groupe…</p></div>
        ) : tab === "capturer" ? (
          <Capture state={state} onCreated={refreshAll} open={open} go={go} />
        ) : tab === "collection" ? (
          <Collection state={state} open={open} go={go} />
        ) : tab === "combat" ? (
          <BattleHub
            groupId={state.group.id}
            me={state.me}
            members={state.members}
            cards={state.cards.filter((c) => !c.pendingConsent)}
            team={state.member.team}
            bots={state.bots}
            refresh={refreshAll}
            notify={notify}
            saveTeam={(cardIds) => api("team", { body: { groupId: state.group.id, cardIds } })}
          />
        ) : tab === "quetes" ? (
          <Quests
            gid={state.group.id}
            home={home}
            cards={state.cards}
            open={open}
            openProgression={() => setSheet("progression")}
            openHunt={() => setSheet("hunt")}
            goHq={(s) => go({ tab: "qg", section: s })}
          />
        ) : (
          <HQ state={state} me={me} section={section} onSection={(s) => go({ tab: "qg", section: s })} home={home} refresh={refreshAll} reloadMe={loadMe} notify={notify} open={open} />
        )}
      </main>
      <nav className="tabs" aria-label="Navigation">
        {TABS.map((t) => {
          const n = badges[t.id] ?? 0;
          return (
            <button key={t.id} className={t.id === "capturer" ? "shoot" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id === "qg" ? { tab: "qg", section: hqSection } : { tab: t.id })}>
              <span className="tab-icon">
                {t.icon}
                {n > 0 && <span className="tab-badge" aria-label={`${n} à voir`}>{n > 9 ? "9+" : n}</span>}
              </span>
              {t.label}
            </button>
          );
        })}
      </nav>
      {sheet === "progression" && state && (
        <ProgressionSheet
          gid={gid}
          meId={state.me.id}
          cards={state.cards}
          names={Object.fromEntries(state.members.map((m) => [m.userId, m.username]))}
          onClose={() => { setSheet(""); loadHome(); }}
          refresh={refreshAll}
          notify={notify}
        />
      )}
      {sheet === "hunt" && state && (
        <HuntSheet
          gid={gid}
          meId={state.me.id}
          cards={state.cards}
          members={state.members}
          coins={state.member.coins}
          onClose={() => { setSheet(""); loadHome(); }}
          openCard={open}
          refresh={refreshAll}
          notify={notify}
        />
      )}
      {card && state && <CardSheet card={card} state={state} onClose={() => setOpenCard(null)} refresh={refreshAll} notify={notify} />}
      {/* Au-dessus de tout, fenêtres comprises : une récompense récupérée dans une fenêtre doit se voir. */}
      <div className="toast-zone" role="status" aria-live="polite">{toast && <div className="toast" key={toast}>{toast}</div>}</div>
    </>
  );
}

// ---------------------------------------------------------------------------

function Landing({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const sample: ClientCard[] = [
    { id: "a", nickname: "Léa", title: "Reine du karaoké", type: "Charmeur", rarity: "epique", holo: false, stats: { pv: 70, atk: 82, def: 60, vit: 78 }, xp: 300, serial: 12, photo: null } as any,
    { id: "b", nickname: "Tom", title: "Le Roi du Dancefloor", type: "Danseur", rarity: "legendaire", holo: true, stats: { pv: 80, atk: 90, def: 70, vit: 92 }, xp: 700, serial: 3, photo: null } as any,
    { id: "c", nickname: "Sam", title: "Gardien du canapé", type: "Chill", rarity: "rare", holo: false, stats: { pv: 90, atk: 50, def: 88, vit: 30 }, xp: 50, serial: 27, photo: null } as any,
  ];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api(`auth/${mode}`, { body: { username, password } });
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="landing">
      <section className="landing-hero">
        <div className="wrap stack">
          <h1>Tes potes sont des cartes rares.</h1>
          <p style={{ fontSize: 18, maxWidth: 560 }}>Prends-les en photo en soirée, l'IA en fait une carte avec ses stats, son type et ses capacités. Collectionne, échange, fais combattre ton équipe.</p>
          <div className="fan" aria-hidden>
            {sample.map((c) => <TCard key={c.id} card={c} />)}
          </div>
        </div>
      </section>
      <section className="wrap" style={{ padding: "24px 16px 40px", width: "100%" }}>
        <div className="stack" style={{ maxWidth: 440, margin: "0 auto" }}>
          <div className="chips" role="tablist">
            <button className="chip" aria-pressed={mode === "register"} onClick={() => setMode("register")}>Créer un compte</button>
            <button className="chip" aria-pressed={mode === "login"} onClick={() => setMode("login")}>J'ai déjà un compte</button>
          </div>
          <form className="panel stack" onSubmit={submit}>
            <label>Pseudo<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" required /></label>
            <label>Mot de passe<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} /></label>
            {err && <div className="error">{err}</div>}
            <button className="btn block" disabled={busy}>{mode === "register" ? "C'est parti" : "Me connecter"}</button>
          </form>
          <div className="steps">
            <div className="step"><b>1</b><p>Crée un groupe privé et partage le code à tes potes.</p></div>
            <div className="step"><b>2</b><p>Photographie quelqu'un, avec son accord. L'IA génère sa carte.</p></div>
            <div className="step"><b>3</b><p>Monte ton équipe de 3, combats et échange avec le groupe.</p></div>
          </div>
        </div>
      </section>
    </div>
  );
}

function GroupGate({ me, onDone, onBack }: { me: Me; onDone: (gid: string) => void; onBack?: () => void }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const run = async (fn: () => Promise<{ id: string }>) => {
    setErr("");
    try {
      onDone((await fn()).id);
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <main className="stack" style={{ maxWidth: 520 }}>
      <h1>Salut {me.user.username}</h1>
      <p className="muted">Les cartes vivent dans des groupes privés : seuls les membres voient les photos.</p>
      {err && <div className="error">{err}</div>}
      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); run(() => api("groups/join", { body: { code } })); }}>
        <h3>Rejoindre avec un code</h3>
        <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex. K7PX2M" maxLength={6} />
        <button className="btn">Rejoindre</button>
      </form>
      <form className="panel stack" onSubmit={(e) => { e.preventDefault(); run(() => api("groups", { body: { name } })); }}>
        <h3>Créer un groupe</h3>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. La bande du jeudi" maxLength={40} />
        <button className="btn dark">Créer</button>
      </form>
      {onBack && <button className="btn ghost" onClick={onBack}>Retour à mes groupes</button>}
      <button className="btn ghost" onClick={async () => { await api("auth/logout", { body: {} }); location.reload(); }}>Me déconnecter</button>
    </main>
  );
}

// ---------------------------------------------------------------------------

function Capture({ state, onCreated, open, go }: { state: State; onCreated: (c: ClientCard) => void; open: (id: string) => void; go: (r: Route) => void }) {
  const [file, setFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [ticket, setTicket] = useState("");
  const [nickname, setNickname] = useState("");
  const [subject, setSubject] = useState("");
  const [consent, setConsent] = useState(false);
  const [asked, setAsked] = useState(false);
  const [kind, setKind] = useState<"inconnu" | "pote">("inconnu");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<CaptureOutcome | null>(null);
  const m = state.member;
  const nextFilm = m.films < FILM_MAX ? Math.max(0, Math.ceil((m.filmsAt + FILM_REGEN_MS - Date.now()) / 60000)) : 0;

  // La photo vient uniquement de l'appareil photo en direct (voir LiveCamera).
  const pick = (shot: Shot) => {
    setFile(shot.blob);
    setPreview(shot.preview);
    setTicket(shot.ticket);
    setResult(null);
    setErr("");
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setErr("");
    try {
      const form = new FormData();
      form.set("photo", file, "photo.jpg");
      form.set("ticket", ticket);
      form.set("groupId", state.group.id);
      form.set("nickname", nickname);
      form.set("subjectKind", kind);
      form.set("consent", kind === "pote" && consent ? "oui" : "non");
      form.set("charter", kind === "inconnu" && consent ? "oui" : "non");
      form.set("strangerConsent", kind === "inconnu" && asked ? "oui" : "non");
      if (subject) form.set("subjectUserId", subject);
      const outcome = await api<CaptureOutcome>("capture", { form });
      setResult(outcome);
      setFile(null);
      setPreview("");
      setNickname("");
      setSubject("");
      setConsent(false);
      setAsked(false);
      onCreated(outcome.card);
    } catch (e: any) {
      // Le jeton de capture ne sert qu'une fois : après un refus, il faut reprendre la photo.
      setErr(e.message);
      setFile(null);
      setPreview("");
      setConsent(false);
    } finally {
      setBusy(false);
    }
  };

  if (busy)
    return (
      <div className="loader">
        <div className="spin" />
        <h2>L'IA étudie la photo…</h2>
        <p className="muted">Elle choisit le type, la rareté et invente les capacités. Ça prend quelques secondes.</p>
      </div>
    );

  // Après la capture, la carte a l'écran pour elle : révélation, butin, puis la suite.
  if (result)
    return <CaptureResult outcome={result} films={m.films} onOpen={() => open(result.card.id)} onAgain={() => setResult(null)} onDone={() => go({ tab: "collection" })} />;

  return (
    <div className="stack">
      <section className="capture-hero">
        <h2>Nouvelle capture</h2>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="films" aria-label={`${m.films} photos sur ${FILM_MAX}`}>
            {Array.from({ length: FILM_MAX }, (_, i) => <i key={i} className={i < m.films ? "on" : ""} />)}
          </div>
          <span className="small">{m.films < FILM_MAX ? `+1 photo dans ${nextFilm >= 60 ? `${Math.floor(nextFilm / 60)} h ${nextFilm % 60}` : nextFilm} min` : "Pellicule pleine"}</span>
        </div>
      </section>
      {preview ? (
        <div className="drop has" style={{ backgroundImage: `url(${preview})`, minHeight: 340 }} />
      ) : (
        <LiveCamera groupId={state.group.id} onShot={pick} />
      )}
      {preview && (
        <div className="panel stack">
          <div className="chips" role="radiogroup" aria-label="Qui est sur la photo">
            <button type="button" className="chip" aria-pressed={kind === "inconnu"} onClick={() => { setKind("inconnu"); setConsent(false); setAsked(false); }}>Un·e inconnu·e</button>
            <button type="button" className="chip" aria-pressed={kind === "pote"} onClick={() => { setKind("pote"); setConsent(false); setAsked(false); }}>Un pote</button>
          </div>
          <label>{kind === "pote" ? "Prénom ou surnom" : "Surnom (optionnel, sinon l'IA en invente un)"}<input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24} placeholder={kind === "pote" ? "Ex. Juju" : "Ex. Le Monsieur au Chapeau"} /></label>
          {kind === "pote" && <label>
            C'est un joueur du groupe ? (optionnel)
            <select value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">Non, ou je ne sais pas</option>
              {state.members.map((p) => <option key={p.userId} value={p.userId}>{p.username}</option>)}
            </select>
            <span className="muted small" style={{ fontWeight: 400 }}>S'il est dans le groupe, il pourra supprimer sa carte à tout moment. C'est aussi ce qui fait compter le Potédex et les primes.</span>
          </label>}
          <label className="row" style={{ alignItems: "start", gap: 10, display: "flex", flexWrap: "nowrap", fontWeight: 400 }}>
            <input type="checkbox" name={kind === "pote" ? "consent" : "charter"} checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 22, height: 22, flex: "none", marginTop: 2 }} />
            <span style={{ flex: 1, minWidth: 0 }}>{kind === "pote"
              ? "Mon pote est d'accord pour devenir une carte dans ce groupe privé."
              : "Lieu public, pas d'enfant, pas de photo prise à travers une fenêtre ou dans un lieu privé, pas de personne en détresse. Si la personne me remarque et refuse, je ne génère pas la carte."}</span>
          </label>
          {kind === "inconnu" && <label className="row" style={{ alignItems: "start", gap: 10, display: "flex", flexWrap: "nowrap", fontWeight: 400 }}>
            <input type="checkbox" name="strangerConsent" checked={asked} onChange={(e) => setAsked(e.target.checked)} style={{ width: 22, height: 22, flex: "none", marginTop: 2 }} />
            <span style={{ flex: 1, minWidth: 0 }}><b>Je lui ai demandé, et c'est oui.</b> Bonus culot de {ENGAGEMENT.street.culotCoins} jetons, et la carte compte pour la chasse : dex de la rue, série, votes de drôlerie. Sans son accord, elle reste une carte comme les autres, mais ne rapporte rien à la chasse.</span>
          </label>}
          {err && <div className="error">{err}</div>}
          <button className="btn block" disabled={(kind === "pote" && !nickname.trim()) || !consent || m.films <= 0} onClick={submit}>
            {m.films <= 0 ? "Plus de pellicule pour l'instant" : "Générer la carte"}
          </button>
          <button className="btn ghost block" onClick={() => { setFile(null); setPreview(""); }}>Reprendre la photo</button>
        </div>
      )}
      {!preview && err && <div className="error">{err}</div>}
      <p className="muted small">L'IA se moque de la tenue, de la pose, de l'attitude et du décor, jamais du corps ni du visage. Seules les photos prises ici, en direct, comptent. Les photos ne sont visibles que par les membres du groupe et disparaissent quand la carte est supprimée. Toute personne peut demander le retrait de sa carte sur <a href="/retrait">la page de retrait</a>.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Collection({ state, open, go }: { state: State; open: (id: string) => void; go: (r: Route) => void }) {
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [type, setType] = useState<string>("");
  const [sort, setSort] = useState<"recent" | "rarete" | "puissance">("recent");
  const mine = state.cards.filter((c) => c.ownerId === state.me.id);
  const list = (scope === "mine" ? mine : state.cards)
    .filter((c) => !type || c.type === type)
    .sort((a, b) => (sort === "rarete" ? rarityIndex(b.rarity) - rarityIndex(a.rarity) || b.createdAt - a.createdAt : sort === "puissance" ? cardPower(b) - cardPower(a) : b.createdAt - a.createdAt));
  const typesOwned = new Set(mine.map((c) => c.type));
  const m = state.member;
  return (
    <div>
      <div className="kpis">
        <div className="kpi"><b>{mine.length}</b><span className="small muted">cartes</span></div>
        <div className="kpi"><b>{collectionScore(mine)}</b><span className="small muted">score</span></div>
        <div className="kpi"><b>{typesOwned.size}/{TYPES.length}</b><span className="small muted">types</span></div>
      </div>
      {m.lastDaily !== todayKey() && <DailyBonus gid={state.group.id} />}
      <SharedCollections gid={state.group.id} cards={state.cards} open={open} part="collections" />
      <div className="section-head">
        <h2>{scope === "mine" ? "Ma collection" : "Tout le groupe"}</h2>
        <select value={sort} onChange={(e) => setSort(e.target.value as any)} style={{ width: "auto" }} aria-label="Trier">
          <option value="recent">Récentes</option>
          <option value="rarete">Rareté</option>
          <option value="puissance">Puissance</option>
        </select>
      </div>
      <div className="chips" style={{ marginBottom: 8 }}>
        <button className="chip" aria-pressed={scope === "mine"} onClick={() => setScope("mine")}>Les miennes</button>
        <button className="chip" aria-pressed={scope === "all"} onClick={() => setScope("all")}>Album du groupe ({state.cards.length})</button>
      </div>
      <div className="chips" style={{ marginBottom: 16 }}>
        <button className="chip" aria-pressed={!type} onClick={() => setType("")}>Tous les types</button>
        {TYPES.map((t) => (
          <button key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)} style={{ borderColor: TYPE_INFO[t].color }}>{t}</button>
        ))}
      </div>
      {list.length ? (
        <div className="grid">{list.map((c) => <TCard key={c.id} card={c} onClick={() => open(c.id)} />)}</div>
      ) : (
        <div className="panel stack" style={{ textAlign: "center" }}>
          <h3>{scope === "mine" ? "Ta collection est vide" : "Aucune carte ici"}</h3>
          <p className="muted">Ta première carte est à une photo d'ici.</p>
          <button className="btn" onClick={() => go({ tab: "capturer" })}>Prendre une photo</button>
        </div>
      )}
    </div>
  );
}

function DailyBonus({ gid }: { gid: string }) {
  const [done, setDone] = useState("");
  return (
    <div className="item" style={{ marginTop: 14, borderColor: "var(--yellow)" }}>
      <span><b>Bonus du jour</b> <span className="muted">· 50 jetons</span></span>
      {done ? <span className="small">{done}</span> : (
        <button className="btn small" onClick={async () => { try { await api("daily", { body: { groupId: gid } }); setDone("+50 jetons !"); } catch (e: any) { setDone(e.message); } }}>Récupérer</button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function CardSheet({ card, state, onClose, refresh, notify }: { card: AppCard; state: State; onClose: () => void; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [err, setErr] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [rename, setRename] = useState<string | null>(null);
  const names = Object.fromEntries(state.members.map((m) => [m.userId, m.username]));
  const me = state.me.id;
  const mine = card.ownerId === me;
  const canDelete = [card.creatorId, card.ownerId, card.subjectUserId, state.group.ownerId].includes(me);
  const lvl = levelFromXp(card.xp);
  const act = async (action: string, extra: any = {}) => {
    setErr("");
    try {
      await api(`cards/${card.id}`, { body: { groupId: state.group.id, action, ...extra } });
      await refresh();
      if (action === "delete") {
        notify("Carte supprimée, photo comprise.");
        onClose();
      }
      if (action === "train") notify(`${card.nickname} s'est entraîné·e.`);
      if (action === "report") notify("Merci. La photo est masquée en attendant l'admin.");
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <Sheet onClose={onClose} label={`Carte de ${card.nickname}`}>
      <div className="big"><TCard card={card} size="big" /></div>
      <div className="stack">
        {card.pendingConsent && <div className="ok">En attente d'accord : pour l'instant, seuls toi et la personne photographiée voyez cette carte.</div>}
        <div>
          <h2>{card.nickname}</h2>
          <p className="muted">{card.title} · {card.type} · bat les {beats(card.type)}</p>
        </div>
        {card.flavor && <p style={{ fontStyle: "italic" }}>« {card.flavor} »</p>}
        {card.lore && <p>{card.lore}</p>}
        {card.weakness && <p className="small"><b>Point faible :</b> {card.weakness}</p>}
        {card.momentTags?.length ? <div className="row" style={{ gap: 6 }}>{card.momentTags.map((t) => <span key={t} className="tag">{t}</span>)}</div> : null}
        <VoteBar gid={state.group.id} cardId={card.id} meId={me} creatorId={card.creatorId} subjectUserId={card.subjectUserId} reported={card.reported} />
        <StatBars card={card} />
        <Abilities card={card} />
        <div className="row small muted">
          <span>Niveau {lvl}{lvl < MAX_LEVEL ? "" : " (max)"}</span>·<span>{card.wins} victoires, {card.losses} défaites</span>·<span>Puissance {cardPower(card)}</span>
        </div>
        <div className="row small muted">
          <span>À {names[card.ownerId] ?? "?"}</span>·<span>capturée par {names[card.creatorId] ?? "?"} {timeAgo(card.createdAt)}</span>
          {card.traits?.length ? <>·<span>inspirée par : {card.traits.join(", ")}</span></> : null}
        </div>
        {err && <div className="error">{err}</div>}
        {mine && lvl < MAX_LEVEL && (
          <button className="btn" onClick={() => act("train")} disabled={state.member.coins < TRAIN_COST(lvl)}>
            Entraîner (+XP) · {TRAIN_COST(lvl)} jetons
          </button>
        )}
        {rename !== null ? (
          <form className="row" onSubmit={(e) => { e.preventDefault(); act("rename", { nickname: rename }).then(() => setRename(null)); }}>
            <input value={rename} onChange={(e) => setRename(e.target.value)} maxLength={24} style={{ flex: 1 }} />
            <button className="btn small">OK</button>
          </form>
        ) : (
          [card.ownerId, card.creatorId, card.subjectUserId].includes(me) && <button className="btn ghost" onClick={() => setRename(card.nickname)}>Renommer</button>
        )}
        {card.reported && state.me.isAdmin && <button className="btn ghost" onClick={() => act("unreport")}>Lever le signalement (la photo redevient visible)</button>}
        {!card.reported && <button className="btn ghost" onClick={() => act("report")}>Signaler cette photo</button>}
        {canDelete && (confirmDelete ? (
          <div className="panel stack">
            <p><b>Supprimer définitivement cette carte et sa photo ?</b> Personne ne pourra la récupérer.</p>
            <div className="row">
              <button className="btn" onClick={() => act("delete")}>Oui, supprimer</button>
              <button className="btn ghost" onClick={() => setConfirmDelete(false)}>Annuler</button>
            </div>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmDelete(true)}>
            {card.subjectUserId === me ? "C'est moi : retirer ma carte du jeu" : "Supprimer la carte"}
          </button>
        ))}
      </div>
    </Sheet>
  );
}
