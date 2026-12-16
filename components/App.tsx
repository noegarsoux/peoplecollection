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
  rarityOf,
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
import { SharedCollections } from "@/src/collections/ui/SharedCollections";
import { Icone } from "@/src/design/icons";
import { MiseAuPoint, Surtitre, Tampon, Vide } from "@/src/design/ui";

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

  if (boot === "loading") return <MiseAuPoint className="plein" />;
  if (boot === "nodb")
    return (
      <main className="stack seul">
        <Surtitre ton="alerte">Hors service</Surtitre>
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
      {/* La têtière : le titre du journal, et l'édition (le groupe) à droite. */}
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="#collection" aria-label="People Collection : retour à la collection" onClick={(e) => { e.preventDefault(); go({ tab: "collection" }); }}>
            <b>People</b>
            <i>collection</i>
          </a>
          {/* Le nom du groupe est écrit en clair ; le vrai <select>, invisible, le recouvre et reçoit le doigt. */}
          <label className="top-edition">
            <span className="pc-micro" aria-hidden="true">Édition</span>
            <span className="top-edition-nom" aria-hidden="true">{me.groups.find((g) => g.id === gid)?.name ?? ""}</span>
            <Icone nom="chevron-bas" />
            <select value={gid} onChange={(e) => (e.target.value === "+" ? setAdding(true) : setGid(e.target.value))} aria-label="Groupe">
              {me.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              <option value="+">+ Nouveau groupe</option>
            </select>
          </label>
        </div>
      </header>
      {/* La ligne de date : jetons, pellicule, série. Elle reste collée en haut quand on fait défiler. */}
      {state && (
        <div className="pills">
          <button type="button" className="pill" data-feel-role="coins" data-value={state.member.coins} onClick={() => setSheet("progression")} aria-label={`${state.member.coins} jetons. Ouvrir la progression`}>
            {Icon.coin}{state.member.coins.toLocaleString("fr-FR")}
          </button>
          <button type="button" className={`pill${state.member.films <= 0 ? " vide" : ""}`} data-feel-role="films" data-value={state.member.films} data-max={FILM_MAX} onClick={() => go({ tab: "capturer" })} aria-label={`Pellicule : ${state.member.films} photos sur ${FILM_MAX}. Prendre une photo`}>
            {Icon.film}{state.member.films}/{FILM_MAX}
          </button>
          <button type="button" className={`pill${home?.hunt?.streakDanger ? " warn" : ""}`} onClick={() => setSheet("hunt")} aria-label={`Série de ${streak} jour${streak > 1 ? "s" : ""}${home?.hunt?.streakDanger ? ", en danger aujourd'hui" : ""}. Ouvrir la chasse`}>
            {Icon.flame}{streak}
          </button>
          <span className="pills-date" aria-hidden="true">{new Date().toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })}</span>
        </div>
      )}
      <main>
        {!state ? (
          <MiseAuPoint legende="Chargement du groupe…" />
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
      <nav className="tabs" aria-label="Navigation" data-feel-role="tabs">
        {TABS.map((t) => {
          const n = badges[t.id] ?? 0;
          return (
            <button key={t.id} className={t.id === "capturer" ? "shoot" : ""} data-feel-role={t.id === "capturer" ? "shoot" : undefined} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id === "qg" ? { tab: "qg", section: hqSection } : { tab: t.id })}>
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
      <div className="toast-zone" role="status" aria-live="polite">{toast && <div className="toast" key={toast} data-feel-role="toast-ok">{toast}</div>}</div>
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
      {/* La une : le titre du journal, sa ligne de date, la manchette. */}
      <header className="landing-tete">
        <span className="brand" data-taille="grand">
          <b>People</b>
          <i>collection</i>
        </span>
        <div className="landing-date pc-micro">
          <span>Édition de nuit</span>
          <span>Privé · entre potes</span>
        </div>
      </header>
      <section className="landing-hero">
        <Surtitre>Exclusif</Surtitre>
        <h1 className="pc-une">Tes potes sont des cartes <em>rares.</em></h1>
        <p className="pc-voix">Les inconnus du métro aussi.</p>
        <div className="fan" aria-hidden>
          {sample.map((c) => <TCard key={c.id} card={c} />)}
        </div>
        <p className="pc-credit">Ph. D.R. · trois spécimens pris sur le vif</p>
        <p className="landing-chapo">Prends-les en photo en soirée, l'IA en fait une carte avec ses stats, son type et ses capacités. Collectionne, échange, fais combattre ton équipe.</p>
      </section>
      <section className="landing-form">
        <div className="pc-rubriques" role="tablist">
          <button type="button" aria-pressed={mode === "register"} onClick={() => setMode("register")}>Créer un compte</button>
          <button type="button" aria-pressed={mode === "login"} onClick={() => setMode("login")}>J'ai déjà un compte</button>
        </div>
        <form onSubmit={submit}>
          <label>Pseudo<input value={username} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" required /></label>
          <label>Mot de passe<input type="password" value={password} onChange={(e) => setP(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={6} /></label>
          {err && <div className="error">{err}</div>}
          <button className="btn block" disabled={busy}>{mode === "register" ? "C'est parti" : "Me connecter"}</button>
        </form>
      </section>
      <section aria-label="Comment ça marche">
        <Surtitre ton="neutre">Mode d'emploi</Surtitre>
        <div className="steps" style={{ marginTop: 12 }}>
          <div className="step"><b>1</b><p>Crée un groupe privé et partage le code à tes potes.</p></div>
          <div className="step"><b>2</b><p>Photographie quelqu'un, avec son accord. L'IA génère sa carte.</p></div>
          <div className="step"><b>3</b><p>Monte ton équipe de 3, combats et échange avec le groupe.</p></div>
        </div>
      </section>
      <p className="landing-pied pc-micro">Les photos ne sortent jamais du groupe. Retrait d'une carte sur simple demande : <a href="/retrait">page de retrait</a>.</p>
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
    <main className="seul porte">
      <header className="tete">
        <Surtitre>La rédaction</Surtitre>
        <h1>Salut {me.user.username}</h1>
        <p className="pc-voix">Les cartes vivent dans des groupes privés : seuls les membres voient les photos.</p>
      </header>
      {err && <div className="error">{err}</div>}
      <form onSubmit={(e) => { e.preventDefault(); run(() => api("groups/join", { body: { code } })); }}>
        <h2>Rejoindre avec un code</h2>
        <label>Code du groupe<input className="porte-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex. K7PX2M" maxLength={6} autoCapitalize="characters" autoComplete="off" /></label>
        <button className="btn">Rejoindre</button>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); run(() => api("groups", { body: { name } })); }}>
        <h2>Créer un groupe</h2>
        <label>Nom du groupe<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. La bande du jeudi" maxLength={40} /></label>
        <button className="btn dark">Créer</button>
      </form>
      <div className="fiche-liens">
        {onBack && <button type="button" className="pc-lien" onClick={onBack}>Retour à mes groupes</button>}
        <button type="button" className="pc-lien" onClick={async () => { await api("auth/logout", { body: {} }); location.reload(); }}>Me déconnecter</button>
      </div>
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
      if (subject) form.set("subjectUserId", subject);
      const outcome = await api<CaptureOutcome>("capture", { form });
      setResult(outcome);
      setFile(null);
      setPreview("");
      setNickname("");
      setSubject("");
      setConsent(false);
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

  // La chambre noire : pendant que l'IA écrit la carte, la photo monte dans le bain.
  if (busy)
    return (
      <div className="labo" role="status">
        <Surtitre ton="alerte">Chambre noire</Surtitre>
        <div className="labo-bain" aria-hidden="true">{preview && <span style={{ backgroundImage: `url(${preview})` }} />}</div>
        <h2 className="pc-titre">L'IA étudie la photo…</h2>
        <p className="pc-voix">Elle choisit le type, la rareté et invente les capacités. Ça prend quelques secondes.</p>
      </div>
    );

  // Après la capture, la carte a l'écran pour elle : révélation, butin, puis la suite.
  if (result)
    return <CaptureResult outcome={result} films={m.films} onOpen={() => open(result.card.id)} onAgain={() => setResult(null)} onDone={() => go({ tab: "collection" })} />;

  return (
    <div className="capture">
      <header className="capture-tete">
        <h2 className="pc-surtitre">Nouvelle capture</h2>
        <div className="films" role="img" aria-label={`${m.films} photos sur ${FILM_MAX}`}>
          {Array.from({ length: FILM_MAX }, (_, i) => <i key={i} className={i < m.films ? "on" : ""} />)}
        </div>
      </header>
      {preview ? (
        // L'épreuve : la photo qu'on vient de prendre, tirée sur papier, à légender.
        <figure className="pc-papier epreuve" style={{ margin: 0 }}>
          <div className="epreuve-photo" style={{ backgroundImage: `url(${preview})` }} />
          <figcaption className="pc-credit">Épreuve · ph. {state.me.username} · à légender</figcaption>
        </figure>
      ) : (
        <LiveCamera groupId={state.group.id} onShot={pick} />
      )}
      {preview && (
        <div className="capture-form">
          <div className="chips" role="radiogroup" aria-label="Qui est sur la photo">
            <button type="button" className="chip" aria-pressed={kind === "inconnu"} onClick={() => { setKind("inconnu"); setConsent(false); }}>Un·e inconnu·e</button>
            <button type="button" className="chip" aria-pressed={kind === "pote"} onClick={() => { setKind("pote"); setConsent(false); }}>Un pote</button>
          </div>
          <label>{kind === "pote" ? "Prénom ou surnom" : "Surnom (optionnel, sinon l'IA en invente un)"}<input value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={24} placeholder={kind === "pote" ? "Ex. Juju" : "Ex. Le Monsieur au Chapeau"} /></label>
          {kind === "pote" && <label>
            C'est un joueur du groupe ? (optionnel)
            <select value={subject} onChange={(e) => setSubject(e.target.value)}>
              <option value="">Non, ou je ne sais pas</option>
              {state.members.map((p) => <option key={p.userId} value={p.userId}>{p.username}</option>)}
            </select>
            <span className="muted small">S'il est dans le groupe, il pourra supprimer sa carte à tout moment. C'est aussi ce qui fait compter le Potédex et les primes.</span>
          </label>}
          <label>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>{kind === "pote"
              ? "Mon pote est d'accord pour devenir une carte dans ce groupe privé."
              : "Lieu public, pas d'enfant, pas de photo prise à travers une fenêtre ou dans un lieu privé, pas de personne en détresse. Si la personne me remarque et refuse, je ne génère pas la carte."}</span>
          </label>
          {err && <div className="error">{err}</div>}
          <div className="pc-pile-serree">
            <button className="btn block" disabled={(kind === "pote" && !nickname.trim()) || !consent || m.films <= 0} onClick={submit}>
              {m.films <= 0 ? "Plus de pellicule pour l'instant" : "Générer la carte"}
            </button>
            <button className="btn ghost block" onClick={() => { setFile(null); setPreview(""); }}>Reprendre la photo</button>
          </div>
        </div>
      )}
      {!preview && err && <div className="error">{err}</div>}
      <p className="pc-legende">{m.films}/{FILM_MAX} vues · {m.films < FILM_MAX ? `+1 photo dans ${nextFilm >= 60 ? `${Math.floor(nextFilm / 60)} h ${nextFilm % 60}` : nextFilm} min` : "Pellicule pleine"}</p>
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
  const names = Object.fromEntries(state.members.map((p) => [p.userId, p.username]));
  // À la une : la dernière prise du groupe, toutes collections confondues.
  const latest = state.cards.reduce<AppCard | null>((best, c) => (!best || c.createdAt > best.createdAt ? c : best), null);
  return (
    <div>
      {latest && (
        <section className="une" aria-label="À la une">
          <Surtitre>À la une</Surtitre>
          <div className="une-grille">
            <div className="une-carte"><TCard card={latest} onClick={() => open(latest.id)} /></div>
            <div className="une-texte">
              <h2 className="pc-titre une-titre">{latest.nickname}</h2>
              <p className="pc-voix">{latest.title}</p>
              <p className="pc-credit">Ph. {names[latest.creatorId] ?? "?"} · {timeAgo(latest.createdAt)}</p>
              <span className="pc-etiquette" data-ton="trait">{rarityOf(latest.rarity).label}</span>
              <button type="button" className="pc-lien" onClick={() => open(latest.id)}>Lire la fiche <Icone nom="aller" /></button>
            </div>
          </div>
        </section>
      )}
      {m.lastDaily !== todayKey() && <DailyBonus gid={state.group.id} />}
      <SharedCollections gid={state.group.id} cards={state.cards} open={open} part="collections" />
      <div className="section-head">
        <h2>{scope === "mine" ? "Ma collection" : "Tout le groupe"}</h2>
        <select value={sort} onChange={(e) => setSort(e.target.value as any)} className="tri" aria-label="Trier">
          <option value="recent">Récentes</option>
          <option value="rarete">Rareté</option>
          <option value="puissance">Puissance</option>
        </select>
      </div>
      <div className="kpis">
        <div className="kpi"><b>{mine.length}</b><span>cartes</span></div>
        <div className="kpi"><b>{collectionScore(mine).toLocaleString("fr-FR")}</b><span>score</span></div>
        <div className="kpi"><b>{typesOwned.size}/{TYPES.length}</b><span>types</span></div>
      </div>
      <div className="pc-rubriques" style={{ marginTop: 16 }}>
        <button type="button" aria-pressed={scope === "mine"} onClick={() => setScope("mine")}>Les miennes</button>
        <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>Album du groupe ({state.cards.length})</button>
      </div>
      <div className="chips" style={{ margin: "12px calc(var(--pc-debord) * -1) 20px" }}>
        <button className="chip" aria-pressed={!type} onClick={() => setType("")}>Tous les types</button>
        {TYPES.map((t) => (
          <button key={t} className="chip" aria-pressed={type === t} onClick={() => setType(t)}>
            <i className="type-pip" style={{ "--type": TYPE_INFO[t].color } as React.CSSProperties} />
            {t}
          </button>
        ))}
      </div>
      {list.length ? (
        <div className="grid">{list.map((c) => <TCard key={c.id} card={c} onClick={() => open(c.id)} />)}</div>
      ) : (
        <Vide
          phrase={scope === "mine" ? "Ta collection est vide" : "Aucune carte ici"}
          legende="Ta première carte est à une photo d'ici."
        >
          <button className="btn" style={{ marginTop: 8 }} onClick={() => go({ tab: "capturer" })}>Prendre une photo</button>
        </Vide>
      )}
    </div>
  );
}

/** Le bon du jour : un coupon à découper, qu'on tamponne une fois encaissé. */
function DailyBonus({ gid }: { gid: string }) {
  const [done, setDone] = useState("");
  const [paid, setPaid] = useState(false);
  return (
    <div className="pc-papier coupon">
      <div>
        <p className="pc-micro">Bonus du jour · à découper avant minuit</p>
        <p className="coupon-titre">Bon pour 50 jetons</p>
        {done && !paid && <p className="small">{done}</p>}
      </div>
      {paid ? (
        <Tampon frappe angle={-7}>Encaissé</Tampon>
      ) : done ? null : (
        <button className="btn small" onClick={async () => { try { await api("daily", { body: { groupId: gid } }); setPaid(true); setDone("+50 jetons !"); } catch (e: any) { setDone(e.message); } }}>Récupérer</button>
      )}
      {paid && <span className="pc-sr" role="status">{done}</span>}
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
      <div className="fiche">
        {card.pendingConsent && <div className="ok">En attente d'accord : pour l'instant, seuls toi et la personne photographiée voyez cette carte.</div>}
        <header className="fiche-tete">
          <h2 className="pc-titre fiche-nom">{card.nickname}</h2>
          <p className="pc-voix">{card.title}</p>
          <p className="pc-legende">
            <i className="type-pip" style={{ "--type": TYPE_INFO[card.type]?.color, marginRight: 6 } as React.CSSProperties} />
            {card.type} · bat les {beats(card.type)} · {rarityOf(card.rarity).label}
          </p>
        </header>
        {card.flavor && <p className="pc-voix fiche-citation">« {card.flavor} »</p>}
        {card.lore && <p>{card.lore}</p>}
        {card.weakness && <p className="small"><b>Point faible :</b> {card.weakness}</p>}
        {card.momentTags?.length ? <div className="row" style={{ gap: 6 }}>{card.momentTags.map((t) => <span key={t} className="tag">{t}</span>)}</div> : null}
        <VoteBar gid={state.group.id} cardId={card.id} meId={me} creatorId={card.creatorId} subjectUserId={card.subjectUserId} reported={card.reported} />
        <section>
          <div className="section-head"><h3>Statistiques</h3><span className="pc-legende">Niveau {lvl}{lvl < MAX_LEVEL ? "" : " (max)"} · Puissance {cardPower(card)}</span></div>
          <StatBars card={card} />
        </section>
        <section>
          <div className="section-head"><h3>Capacités</h3><span className="pc-legende">{card.wins} victoires, {card.losses} défaites</span></div>
          <Abilities card={card} />
        </section>
        <div className="fiche-meta pc-credit">
          <span>À {names[card.ownerId] ?? "?"} · capturée par {names[card.creatorId] ?? "?"} {timeAgo(card.createdAt)}</span>
          {card.traits?.length ? <span>Inspirée par : {card.traits.join(", ")}</span> : null}
        </div>
        {err && <div className="error">{err}</div>}
        <div className="fiche-actions">
          {mine && lvl < MAX_LEVEL && (
            <button className="btn block" onClick={() => act("train")} disabled={state.member.coins < TRAIN_COST(lvl)}>
              Entraîner (+XP) · {TRAIN_COST(lvl)} jetons
            </button>
          )}
          {rename !== null ? (
            <form className="row" style={{ flexWrap: "nowrap", alignItems: "flex-end" }} onSubmit={(e) => { e.preventDefault(); act("rename", { nickname: rename }).then(() => setRename(null)); }}>
              <input value={rename} onChange={(e) => setRename(e.target.value)} maxLength={24} style={{ flex: 1 }} aria-label="Nouveau surnom" />
              <button className="btn small">OK</button>
            </form>
          ) : (
            [card.ownerId, card.creatorId, card.subjectUserId].includes(me) && <button className="btn ghost block" onClick={() => setRename(card.nickname)}>Renommer</button>
          )}
          {canDelete && confirmDelete && (
            <div className="panel stack">
              <p><b>Supprimer définitivement cette carte et sa photo ?</b> Personne ne pourra la récupérer.</p>
              <div className="row">
                <button className="btn danger" onClick={() => act("delete")}>Oui, supprimer</button>
                <button className="btn ghost" onClick={() => setConfirmDelete(false)}>Annuler</button>
              </div>
            </div>
          )}
          <div className="fiche-liens">
            {card.reported && state.me.isAdmin && <button type="button" className="pc-lien" onClick={() => act("unreport")}>Lever le signalement (la photo redevient visible)</button>}
            {!card.reported && <button type="button" className="pc-lien" onClick={() => act("report")}>Signaler cette photo</button>}
            {canDelete && !confirmDelete && (
              <button type="button" className="pc-lien" onClick={() => setConfirmDelete(true)}>
                {card.subjectUserId === me ? "C'est moi : retirer ma carte du jeu" : "Supprimer la carte"}
              </button>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
