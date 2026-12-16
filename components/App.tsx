"use client";
import BattleHub from "@/src/battle/ui/BattleHub";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FILM_MAX,
  FILM_REGEN_MS,
  MAX_LEVEL,
  RARITIES,
  TRAIN_COST,
  TYPES,
  TYPE_INFO,
  beats,
  cardPower,
  collectionScore,
  levelFromXp,
  rarityIndex,
  rarityOf,
  simulateBattle,
  type BattleResult,
} from "@/lib/game";
import { CardReveal } from "@/src/cards/CardReveal";
import { toCardView } from "@/src/cards/adapter";
import { LiveCamera, type Shot } from "./LiveCamera";
import { ToneOnboarding, ToneSetting, type Tone } from "./ToneChoice";
import { Abilities, Icon, Sheet, StatBars, TCard, api, shrinkImage, timeAgo, type ClientCard } from "./ui";
import ProgressionSheet from "@/src/economy/ui/ProgressionSheet";
import HuntSheet from "@/src/engagement/ui/HuntSheet";
import VoteBar from "@/src/engagement/ui/VoteBar";
import huntCss from "@/src/engagement/ui/hunt.module.css";
import { SharedCollections } from "@/src/collections/ui/SharedCollections";

type Me = { user: { id: string; username: string; roast: Tone | null; toneAccepted: boolean }; groups: { id: string; name: string; code: string; isOwner: boolean }[] };
type Member = { userId: string; username: string; coins: number; elo: number; films: number; filmsAt: number; lastDaily: string; team: string[]; wins: number; losses: number; captures: number; trades: number };
type State = {
  me: { id: string; username: string; isAdmin: boolean };
  group: { id: string; name: string; code: string; ownerId: string };
  member: Member;
  members: Member[];
  cards: ClientCard[];
  feed: { id: string; at: number; kind: string; text: string; cardId?: string }[];
  trades: any[];
  battles: any[];
  bots: { id: string; label: string; reward: number }[];
};
type Tab = "capturer" | "collection" | "combat" | "echanges" | "groupe";
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "collection", label: "Collection", icon: Icon.cards },
  { id: "combat", label: "Combat", icon: Icon.fight },
  { id: "capturer", label: "Photo", icon: Icon.camera },
  { id: "echanges", label: "Échanges", icon: Icon.trade },
  { id: "groupe", label: "Groupe", icon: Icon.group },
];

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const [boot, setBoot] = useState<"loading" | "anon" | "ready" | "nodb">("loading");
  const [gid, setGid] = useState<string>("");
  const [state, setState] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>("collection");
  const [openCard, setOpenCard] = useState<string | null>(null);
  const [toast, setToast] = useState<string>("");
  const [showProgression, setShowProgression] = useState(false);
  const [showHunt, setShowHunt] = useState(false);
  const [badge, setBadge] = useState<{ unread: number; streak: number; streakDanger: boolean; wantedMe: boolean } | null>(null);

  const loadMe = useCallback(async () => {
    try {
      const m = await api<Me>("me");
      setMe(m);
      setBoot("ready");
      const saved = localStorage.getItem("pc_group");
      setGid((g) => (m.groups.some((x) => x.id === g) ? g : m.groups.find((x) => x.id === saved)?.id ?? m.groups[0]?.id ?? ""));
    } catch (e: any) {
      setBoot(e.code === "DB_NOT_CONFIGURED" ? "nodb" : "anon");
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!gid) return;
    try {
      setState(await api<State>(`state?g=${gid}`));
    } catch (e: any) {
      if (e.status === 403) loadMe();
    }
  }, [gid, loadMe]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);
  useEffect(() => {
    if (!gid) return;
    localStorage.setItem("pc_group", gid);
    setState(null);
    refresh();
    const t = setInterval(refresh, 20000);
    return () => clearInterval(t);
  }, [gid, refresh]);
  const loadBadge = useCallback(() => {
    if (gid) api(`engagement/badge?g=${gid}`).then(setBadge, () => {});
  }, [gid]);
  useEffect(() => {
    loadBadge();
    const t = setInterval(loadBadge, 30000);
    return () => clearInterval(t);
  }, [loadBadge]);
  // Lien d'une notification push : /?g=<groupe>&hunt=1
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (q.get("hunt") && me) {
      const g = q.get("g");
      if (g && me.groups.some((x) => x.id === g)) setGid(g);
      setShowHunt(true);
      history.replaceState(null, "", location.pathname + location.hash);
    }
  }, [me]);
  useEffect(() => {
    const fromHash = () => {
      const h = location.hash.slice(1) as Tab;
      if (TABS.some((t) => t.id === h)) setTab(h);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);
  const go = (t: Tab) => {
    setTab(t);
    history.replaceState(null, "", `#${t}`);
    window.scrollTo({ top: 0 });
  };
  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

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
  if (!me.groups.length || !gid) return <GroupGate me={me} onDone={(id) => { setGid(id); loadMe(); }} />;

  const card = state?.cards.find((c) => c.id === openCard);
  return (
    <>
      <header className="top">
        <div className="top-inner">
          <div className="row" style={{ gap: 12 }}>
            <span className="brand">People</span>
            <select value={gid} onChange={(e) => (e.target.value === "+" ? (setGid(""), setMe({ ...me, groups: [] })) : setGid(e.target.value))} aria-label="Groupe">
              {me.groups.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
              <option value="+">+ Nouveau groupe</option>
            </select>
          </div>
          {state && (
            <div className="pills">
              <span className="pill" title="Jetons">{state.member.coins} jetons</span>
              <span className="pill" title="Pellicule">{state.member.films}/{FILM_MAX} photos</span>
              <button className="pill" style={{ border: 0, color: "inherit", font: "inherit", cursor: "pointer" }} onClick={() => setShowProgression(true)}>★ Progression</button>
              <button className="pill" style={{ border: 0, color: "inherit", font: "inherit", cursor: "pointer", position: "relative" }} onClick={() => setShowHunt(true)} aria-label="Chasse : Potédex, avis de recherche, récap">
                {badge?.streakDanger ? "⏳" : badge?.wantedMe ? "🎯" : "🔥"} {badge?.streak ?? 0}
                {badge?.unread ? <span className={huntCss.dot}>{badge.unread}</span> : null}
              </button>
            </div>
          )}
        </div>
      </header>
      <main>
        {toast && <div className="ok" style={{ marginBottom: 14 }} role="status">{toast}</div>}
        {!state ? (
          <div className="loader"><div className="spin" /><p className="muted">Chargement du groupe…</p></div>
        ) : tab === "capturer" ? (
          <Capture state={state} onCreated={(c) => { refresh(); loadBadge(); setOpenCard(c.id); }} />
        ) : tab === "collection" ? (
          <Collection state={state} open={setOpenCard} go={go} />
        ) : tab === "combat" ? (
          <BattleHub
            groupId={state.group.id}
            me={state.me}
            members={state.members}
            cards={state.cards}
            team={state.member.team}
            bots={state.bots}
            refresh={refresh}
            notify={notify}
            saveTeam={(cardIds) => api("team", { body: { groupId: state.group.id, cardIds } })}
          />
        ) : tab === "echanges" ? (
          <Trades state={state} refresh={refresh} notify={notify} open={setOpenCard} />
        ) : (
          <GroupView state={state} me={me} refresh={refresh} reloadMe={loadMe} notify={notify} open={setOpenCard} />
        )}
      </main>
      <nav className="tabs" aria-label="Navigation">
        {TABS.map((t) => (
          <button key={t.id} className={t.id === "capturer" ? "shoot" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)}>
            {t.icon}
            {t.label}
          </button>
        ))}
      </nav>
      {showProgression && state && (
        <ProgressionSheet
          gid={gid}
          meId={state.me.id}
          cards={state.cards}
          names={Object.fromEntries(state.members.map((m) => [m.userId, m.username]))}
          onClose={() => setShowProgression(false)}
          refresh={refresh}
          notify={notify}
        />
      )}
      {showHunt && state && (
        <HuntSheet
          gid={gid}
          meId={state.me.id}
          cards={state.cards}
          members={state.members}
          coins={state.member.coins}
          onClose={() => { setShowHunt(false); loadBadge(); }}
          openCard={setOpenCard}
          refresh={refresh}
          notify={notify}
        />
      )}
      {card && state && <CardSheet card={card} state={state} onClose={() => setOpenCard(null)} refresh={refresh} notify={notify} />}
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

function GroupGate({ me, onDone }: { me: Me; onDone: (gid: string) => void }) {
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
      {me.groups.length > 0 && <button className="btn ghost" onClick={() => onDone(me.groups[0].id)}>Retour à mes groupes</button>}
      <button className="btn ghost" onClick={async () => { await api("auth/logout", { body: {} }); location.reload(); }}>Me déconnecter</button>
    </main>
  );
}

// ---------------------------------------------------------------------------

function Capture({ state, onCreated }: { state: State; onCreated: (c: ClientCard) => void }) {
  const [file, setFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [ticket, setTicket] = useState("");
  const [nickname, setNickname] = useState("");
  const [subject, setSubject] = useState("");
  const [consent, setConsent] = useState(false);
  const [kind, setKind] = useState<"inconnu" | "pote">("inconnu");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<ClientCard | null>(null);
  const [hunt, setHunt] = useState<string[]>([]);
  const [colNotes, setColNotes] = useState<{ kind: string; text: string }[]>([]);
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
      const { card, engagement, collections } = await api<{ card: ClientCard; engagement?: { notifications: string[] } | null; collections?: { kind: string; text: string }[] }>("capture", { form });
      setResult(card);
      setHunt(engagement?.notifications ?? []);
      setColNotes(collections ?? []);
      setFile(null);
      setPreview("");
      setNickname("");
      setSubject("");
      setConsent(false);
      onCreated(card);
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
            <span className="muted small" style={{ fontWeight: 400 }}>S'il est dans le groupe, il pourra supprimer sa carte à tout moment. C'est aussi ce qui fait compter le Potédex et les primes.</span>
          </label>}
          <label className="row" style={{ alignItems: "start", gap: 10, display: "flex", fontWeight: 400 }}>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ width: 22, height: 22, flex: "none", marginTop: 2 }} />
            <span>{kind === "pote"
              ? "Mon pote est d'accord pour devenir une carte dans ce groupe privé."
              : "Lieu public, pas d'enfant, pas de photo prise à travers une fenêtre ou dans un lieu privé, pas de personne en détresse. Si la personne me remarque et refuse, je ne génère pas la carte."}</span>
          </label>
          {err && <div className="error">{err}</div>}
          <button className="btn block" disabled={(kind === "pote" && !nickname.trim()) || !consent || m.films <= 0} onClick={submit}>
            {m.films <= 0 ? "Plus de pellicule pour l'instant" : "Générer la carte"}
          </button>
          <button className="btn ghost block" onClick={() => { setFile(null); setPreview(""); }}>Reprendre la photo</button>
        </div>
      )}
      {!preview && err && <div className="error">{err}</div>}
      {result && (
        <>
          <CardReveal key={result.id} card={toCardView(result)} width={260} backdrop />
          {hunt.length > 0 && <ul className={huntCss.toastList} style={{ padding: 0, margin: 0 }}>{hunt.map((h, i) => <li key={i}>{h}</li>)}</ul>}
          {colNotes.map((n, i) => (
            <p key={i} className={n.kind === "doublon" || n.kind === "limite" ? "muted small" : "small"}><b>{n.kind === "naissance" || n.kind === "objectif" || n.kind === "complete" ? "Collections : " : ""}</b>{n.text}</p>
          ))}
        </>
      )}
      <p className="muted small">L'IA se moque de la tenue, de la pose, de l'attitude et du décor, jamais du corps ni du visage. Seules les photos prises ici, en direct, comptent. Les photos ne sont visibles que par les membres du groupe et disparaissent quand la carte est supprimée. Toute personne peut demander le retrait de sa carte sur <a href="/retrait">la page de retrait</a>.</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Collection({ state, open, go }: { state: State; open: (id: string) => void; go: (t: Tab) => void }) {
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
      {m.lastDaily !== new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Brussels" }) && <DailyBonus gid={state.group.id} />}
      <SharedCollections gid={state.group.id} cards={state.cards} open={open} />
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
          <button className="btn" onClick={() => go("capturer")}>Prendre une photo</button>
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

function CardSheet({ card, state, onClose, refresh, notify }: { card: ClientCard; state: State; onClose: () => void; refresh: () => Promise<void>; notify: (m: string) => void }) {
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
        <div>
          <h2>{card.nickname}</h2>
          <p className="muted">{card.title} · {card.type} · bat les {beats(card.type)}</p>
        </div>
        {card.flavor && <p style={{ fontStyle: "italic" }}>« {card.flavor} »</p>}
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

// ---------------------------------------------------------------------------

function Combat({ state, refresh, notify }: { state: State; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const mine = state.cards.filter((c) => c.ownerId === state.me.id).sort((a, b) => cardPower(b) - cardPower(a));
  const [team, setTeam] = useState<string[]>(() => state.member.team.filter((id) => mine.some((c) => c.id === id)));
  const [replay, setReplay] = useState<{ record: any; result: BattleResult; coins: number } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const names = Object.fromEntries(state.members.map((m) => [m.userId, m.username]));
  const toggle = (id: string) => setTeam((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= 3 ? t : [...t, id]));
  const saved = JSON.stringify(team) === JSON.stringify(state.member.team);
  const fight = async (opponent: string) => {
    setErr("");
    setBusy(true);
    try {
      const { record, coins } = await api<any>("battle", { body: { groupId: state.group.id, opponent, cardIds: team } });
      setReplay({ record, coins, result: simulateBattle(record.teamA, record.teamB, record.seed) });
      refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (replay) return <Replay data={replay} names={names} onClose={() => setReplay(null)} />;
  const opponents = state.members.filter((m) => m.userId !== state.me.id && state.cards.some((c) => c.ownerId === m.userId));
  return (
    <div>
      <div className="section-head">
        <h2>Ton équipe</h2>
        <span className="muted small">{team.length}/3</span>
      </div>
      {mine.length ? (
        <>
          <p className="muted small" style={{ marginBottom: 12 }}>Touche jusqu'à 3 cartes. Ton équipe enregistrée défend aussi quand un pote te défie.</p>
          <div className="grid">{mine.map((c) => <TCard key={c.id} card={c} selected={team.includes(c.id)} onClick={() => toggle(c.id)} />)}</div>
          {!saved && team.length > 0 && (
            <button className="btn dark block" style={{ marginTop: 14 }} onClick={async () => { await api("team", { body: { groupId: state.group.id, cardIds: team } }); await refresh(); notify("Équipe de défense enregistrée."); }}>
              Enregistrer comme équipe de défense
            </button>
          )}
        </>
      ) : (
        <div className="panel"><p>Il te faut au moins une carte pour combattre. Va prendre une photo !</p></div>
      )}
      {err && <div className="error" style={{ marginTop: 14 }}>{err}</div>}
      <div className="section-head"><h2>Défier un pote</h2></div>
      <div className="list">
        {opponents.length ? opponents.map((o) => (
          <div className="item" key={o.userId}>
            <span><b>{o.username}</b> <span className="muted small">· {o.elo} pts · {o.wins}V {o.losses}D</span></span>
            <button className="btn small" disabled={!team.length || busy} onClick={() => fight(o.userId)}>Défier</button>
          </div>
        )) : <p className="muted">Personne d'autre n'a encore de carte dans ce groupe.</p>}
      </div>
      <div className="section-head"><h2>Entraînement</h2></div>
      <div className="list">
        {state.bots.map((b) => (
          <div className="item" key={b.id}>
            <span><b>{b.label}</b> <span className="muted small">· gagne {b.reward} jetons</span></span>
            <button className="btn small dark" disabled={!team.length || busy} onClick={() => fight(`bot:${b.id}`)}>Jouer</button>
          </div>
        ))}
      </div>
      {state.battles.length > 0 && (
        <>
          <div className="section-head"><h2>Derniers combats</h2></div>
          <div className="list">
            {state.battles.map((b) => {
              const iWasA = b.a === state.me.id;
              const won = (b.winner === 0) === iWasA;
              const other = iWasA ? (b.b.startsWith("bot:") ? "Entraînement" : names[b.b] ?? "?") : names[b.a] ?? "?";
              return (
                <button key={b.id} className="item" style={{ cursor: "pointer", textAlign: "left" }} onClick={() => setReplay({ record: b, coins: b.reward, result: simulateBattle(b.teamA, b.teamB, b.seed) })}>
                  <span><b style={{ color: won ? "#2fb8a6" : "var(--red)" }}>{won ? "Victoire" : "Défaite"}</b> {iWasA ? "contre" : "défendu contre"} {other}</span>
                  <span className="muted small">{timeAgo(b.at)}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function Replay({ data, names, onClose }: { data: { record: any; result: BattleResult; coins: number }; names: Record<string, string>; onClose: () => void }) {
  const { result, record } = data;
  const [step, setStep] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (step >= result.events.length) return;
    const t = setTimeout(() => setStep((s) => s + 1), 650);
    return () => clearTimeout(t);
  }, [step, result.events.length]);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [step]);
  const done = step >= result.events.length;
  const current = result.events[Math.max(0, step - 1)];
  const hp = step === 0 ? Object.fromEntries(result.fighters.map((f) => [f.key, f.maxHp])) : current.hp;
  const nameB = String(record.b).startsWith("bot:") ? "Entraînement" : names[record.b] ?? "Adversaire";
  const side = (s: 0 | 1) => (
    <div className="side">
      {result.fighters.filter((f) => f.side === s).map((f) => (
        <div key={f.key} className={`fighter${current && !done && current.actor === f.key ? " acting" : ""}${hp[f.key] <= 0 ? " ko" : ""}`}>
          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</div>
          <div className="muted" style={{ fontSize: 11 }}>{f.type}</div>
          <div className="hp"><i style={{ width: `${Math.max(0, (hp[f.key] / f.maxHp) * 100)}%` }} /></div>
          <div style={{ fontSize: 11 }}>{hp[f.key]} / {f.maxHp}</div>
        </div>
      ))}
    </div>
  );
  return (
    <div className="arena">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>{names[record.a] ?? "Toi"} contre {nameB}</h2>
        {!done && <button className="btn ghost small" onClick={() => setStep(result.events.length)}>Passer</button>}
      </div>
      {side(1)}
      <div className="vs">{done ? (result.winner === 0 ? `Victoire de ${names[record.a] ?? "l'attaquant"}` : `Victoire de ${nameB}`) : `Tour ${current?.round ?? 1}`}</div>
      {side(0)}
      <div className="log" ref={logRef} aria-live="polite">
        {result.events.slice(0, step).map((e, i) => <p key={i}>{e.text}</p>)}
        {step === 0 && <p className="muted">Le combat commence…</p>}
      </div>
      {done && (
        <div className="panel stack">
          <p>
            <b>{data.coins} jetons gagnés</b>
            {record.delta ? ` · ${record.delta > 0 ? "+" : ""}${record.delta} points de classement` : ""}. Les cartes engagées gagnent de l'expérience.
          </p>
          <button className="btn" onClick={onClose}>Retour</button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Trades({ state, refresh, notify, open }: { state: State; refresh: () => Promise<void>; notify: (m: string) => void; open: (id: string) => void }) {
  const [builder, setBuilder] = useState(false);
  const [err, setErr] = useState("");
  const names = Object.fromEntries(state.members.map((m) => [m.userId, m.username]));
  const byId = Object.fromEntries(state.cards.map((c) => [c.id, c]));
  const act = async (id: string, action: string) => {
    setErr("");
    try {
      await api(`trades/${id}`, { body: { groupId: state.group.id, action } });
      await refresh();
      notify(action === "accept" ? "Échange conclu !" : "C'est noté.");
    } catch (e: any) {
      setErr(e.message);
      refresh();
    }
  };
  if (builder) return <TradeBuilder state={state} onDone={() => { setBuilder(false); refresh(); notify("Proposition envoyée."); }} onCancel={() => setBuilder(false)} />;
  const pending = state.trades.filter((t) => t.status === "pending");
  const past = state.trades.filter((t) => t.status !== "pending").slice(0, 10);
  const statusLabel: Record<string, string> = { accepted: "Accepté", declined: "Refusé", cancelled: "Annulé", failed: "Impossible" };
  const cardsRow = (ids: string[]) => (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))", gap: 8 }}>
      {ids.map((id) => (byId[id] ? <TCard key={id} card={byId[id]} onClick={() => open(id)} /> : <span key={id} className="muted small">Carte disparue</span>))}
    </div>
  );
  return (
    <div>
      <div className="section-head">
        <h2>Échanges</h2>
        <button className="btn small" onClick={() => setBuilder(true)}>Proposer</button>
      </div>
      {err && <div className="error" style={{ marginBottom: 12 }}>{err}</div>}
      {pending.length === 0 && <p className="muted">Aucun échange en cours. Propose une carte contre une autre, avec ou sans jetons.</p>}
      <div className="stack">
        {pending.map((t) => {
          const incoming = t.to === state.me.id;
          return (
            <div key={t.id} className="panel stack">
              <b>{incoming ? `${names[t.from] ?? "?"} te propose :` : `Ta proposition à ${names[t.to] ?? "?"} :`}</b>
              {t.message && <p style={{ fontStyle: "italic" }}>« {t.message} »</p>}
              <span className="small muted">{incoming ? "Tu reçois" : "Tu donnes"}{t.coinsGive ? ` · ${t.coinsGive} jetons` : ""}</span>
              {cardsRow(t.give)}
              <span className="small muted">{incoming ? "Tu donnes" : "Tu reçois"}{t.coinsTake ? ` · ${t.coinsTake} jetons` : ""}</span>
              {cardsRow(t.take)}
              <div className="row">
                {incoming ? (
                  <>
                    <button className="btn" onClick={() => act(t.id, "accept")}>Accepter</button>
                    <button className="btn ghost" onClick={() => act(t.id, "decline")}>Refuser</button>
                  </>
                ) : (
                  <button className="btn ghost" onClick={() => act(t.id, "cancel")}>Annuler</button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {past.length > 0 && (
        <>
          <div className="section-head"><h3>Historique</h3></div>
          <div className="list">
            {past.map((t) => (
              <div className="item" key={t.id}>
                <span className="small">{t.from === state.me.id ? `Vers ${names[t.to] ?? "?"}` : `De ${names[t.from] ?? "?"}`} · {t.give.length + t.take.length} carte(s)</span>
                <span className="small"><b>{statusLabel[t.status]}</b></span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function TradeBuilder({ state, onDone, onCancel }: { state: State; onDone: () => void; onCancel: () => void }) {
  const others = state.members.filter((m) => m.userId !== state.me.id);
  const [to, setTo] = useState(others[0]?.userId ?? "");
  const [give, setGive] = useState<string[]>([]);
  const [take, setTake] = useState<string[]>([]);
  const [coinsGive, setCG] = useState(0);
  const [coinsTake, setCT] = useState(0);
  const [message, setMessage] = useState("");
  const [err, setErr] = useState("");
  const mine = state.cards.filter((c) => c.ownerId === state.me.id);
  const theirs = state.cards.filter((c) => c.ownerId === to);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : list.length >= 5 ? list : [...list, id]);
  const send = async () => {
    setErr("");
    try {
      await api("trades", { body: { groupId: state.group.id, to, give, take, coinsGive, coinsTake, message } });
      onDone();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  if (!others.length) return <div className="panel stack"><p>Invite des potes dans le groupe pour pouvoir échanger.</p><button className="btn ghost" onClick={onCancel}>Retour</button></div>;
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>Nouvel échange</h2>
        <button className="btn ghost small" onClick={onCancel}>Annuler</button>
      </div>
      <label>Avec
        <select value={to} onChange={(e) => { setTo(e.target.value); setTake([]); }}>
          {others.map((o) => <option key={o.userId} value={o.userId}>{o.username}</option>)}
        </select>
      </label>
      <h3>Tu donnes</h3>
      {mine.length ? <div className="grid">{mine.map((c) => <TCard key={c.id} card={c} selected={give.includes(c.id)} onClick={() => toggle(give, setGive, c.id)} />)}</div> : <p className="muted">Tu n'as pas encore de carte.</p>}
      <label>Et des jetons (tu en as {state.member.coins})<input type="number" min={0} max={state.member.coins} value={coinsGive} onChange={(e) => setCG(Math.max(0, +e.target.value))} /></label>
      <h3>Tu demandes</h3>
      {theirs.length ? <div className="grid">{theirs.map((c) => <TCard key={c.id} card={c} selected={take.includes(c.id)} onClick={() => toggle(take, setTake, c.id)} />)}</div> : <p className="muted">Ce joueur n'a pas de carte.</p>}
      <label>Et des jetons<input type="number" min={0} value={coinsTake} onChange={(e) => setCT(Math.max(0, +e.target.value))} /></label>
      <label>Un petit mot (optionnel)<input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} /></label>
      {err && <div className="error">{err}</div>}
      <button className="btn block" disabled={!give.length && !take.length} onClick={send}>Envoyer la proposition</button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function GroupView({ state, me, refresh, reloadMe, notify, open }: { state: State; me: Me; refresh: () => Promise<void>; reloadMe: () => Promise<void>; notify: (m: string) => void; open: (id: string) => void }) {
  const [board, setBoard] = useState<"elo" | "collection" | "captures">("elo");
  const [danger, setDanger] = useState<"" | "leave" | "delete-group" | "delete-account">("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const ranking = useMemo(() => {
    const score = (m: Member) => (board === "elo" ? m.elo : board === "collection" ? collectionScore(state.cards.filter((c) => c.ownerId === m.userId)) : m.captures);
    return [...state.members].map((m) => ({ m, s: score(m) })).sort((a, b) => b.s - a.s);
  }, [board, state]);
  const badges = useMemo(() => {
    const mine = state.cards.filter((c) => c.ownerId === state.me.id);
    const m = state.member;
    return [
      { label: "Premier cliché", ok: m.captures >= 1 },
      { label: "Paparazzi (10 captures)", ok: m.captures >= 10 },
      { label: "Une Légendaire", ok: mine.some((c) => rarityIndex(c.rarity) >= 4) },
      { label: "Holo en poche", ok: mine.some((c) => c.holo) },
      { label: "Tous les types", ok: new Set(mine.map((c) => c.type)).size === TYPES.length },
      { label: "Premier échange", ok: m.trades >= 1 },
      { label: "Gladiateur (10 victoires)", ok: m.wins >= 10 },
      { label: "Niveau 10", ok: mine.some((c) => levelFromXp(c.xp) >= 10) },
    ];
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Rejoins mon groupe « ${state.group.name} » sur People Collection : ${location.origin} · code ${state.group.code}`);
      notify("Invitation copiée.");
    } catch {
      notify(`Code : ${state.group.code}`);
    }
  };
  const doDanger = async () => {
    setErr("");
    try {
      if (danger === "leave") await api("groups/leave", { body: { groupId: state.group.id } });
      if (danger === "delete-group") await api("groups/delete", { body: { groupId: state.group.id } });
      if (danger === "delete-account") {
        await api("me/delete", { body: { password } });
        location.reload();
        return;
      }
      localStorage.removeItem("pc_group");
      setDanger("");
      await reloadMe();
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div>
      <section className="capture-hero" style={{ marginBottom: 6 }}>
        <h2>{state.group.name}</h2>
        <p>{state.members.length} joueur{state.members.length > 1 ? "s" : ""} · {state.cards.length} cartes · code <b style={{ letterSpacing: ".08em" }}>{state.group.code}</b></p>
        <button className="btn" onClick={copy}>Copier l'invitation</button>
      </section>

      <div className="section-head">
        <h2>Classement</h2>
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        <button className="chip" aria-pressed={board === "elo"} onClick={() => setBoard("elo")}>Combat</button>
        <button className="chip" aria-pressed={board === "collection"} onClick={() => setBoard("collection")}>Collection</button>
        <button className="chip" aria-pressed={board === "captures"} onClick={() => setBoard("captures")}>Captures</button>
      </div>
      <div className="list">
        {ranking.map(({ m, s }, i) => (
          <div className="item" key={m.userId} style={m.userId === state.me.id ? { borderColor: "var(--red)" } : undefined}>
            <span className="row" style={{ gap: 8 }}><span className="rank">{i + 1}</span><b>{m.username}</b>{m.userId === state.group.ownerId && <span className="tag">admin</span>}</span>
            <b>{s}</b>
          </div>
        ))}
      </div>

      <div className="section-head"><h2>Succès</h2><span className="muted small">{badges.filter((b) => b.ok).length}/{badges.length}</span></div>
      <div className="chips" style={{ flexWrap: "wrap" }}>
        {badges.map((b) => <span key={b.label} className="chip" aria-pressed={b.ok} style={{ cursor: "default", opacity: b.ok ? 1 : 0.55 }}>{b.label}</span>)}
      </div>

      <div className="section-head"><h2>Fil de la soirée</h2></div>
      <div className="list">
        {state.feed.map((f) => (
          <div className="item" key={f.id} onClick={f.cardId && state.cards.some((c) => c.id === f.cardId) ? () => open(f.cardId!) : undefined} style={f.cardId ? { cursor: "pointer" } : undefined}>
            <span>{f.text}</span>
            <span className="muted small" style={{ whiteSpace: "nowrap" }}>{timeAgo(f.at)}</span>
          </div>
        ))}
      </div>

      <div className="section-head"><h2>Règles du jeu</h2></div>
      <div className="panel stack small">
        <p><b>Raretés :</b> {RARITIES.map((r) => r.label).join(", ")}. L'aura de la photo (énergie, mise en scène) augmente les chances. 6 % des cartes sortent en holo (+5 % de stats).</p>
        <p><b>Types :</b> chacun bat le suivant (dégâts ×1,5) : {TYPES.join(" › ")} › {TYPES[0]}.</p>
        <p><b>Combats :</b> 3 contre 3, au tour par tour : toi et ton adversaire choisissez en même temps (capacité, garde ou changement). La hype monte avec les coups et débloque le Moment de gloire. Contre les bots, contre l'équipe de défense d'un pote, ou en duel en direct. Les cartes gagnent de l'XP et montent jusqu'au niveau {MAX_LEVEL} (+4 % de stats par niveau).</p>
        <p><b>Jetons :</b> bonus quotidien, captures, combats. Ils servent à entraîner les cartes et à pimenter les échanges.</p>
        <p><b>Pellicule :</b> {FILM_MAX} photos max, une de plus toutes les 2 heures.</p>
      </div>

      <div className="section-head"><h2>Vie privée</h2></div>
      <div className="panel stack small">
        <p>On ne photographie que des personnes d'accord. Les photos ne sont visibles que par les membres du groupe, jamais publiques.</p>
        <p>La personne photographiée (si elle est dans le groupe), le créateur, le propriétaire de la carte et l'admin peuvent supprimer une carte : la photo est effacée avec. N'importe qui peut signaler une photo pour la masquer immédiatement.</p>
        <p>Une personne photographiée peut demander le retrait de sa carte sans compte, sur <a href="/retrait">{typeof location !== "undefined" ? location.host : ""}/retrait</a>. Les demandes arrivent chez l'admin, {state.members.find((m) => m.userId === state.group.ownerId)?.username ?? "le créateur du groupe"}.</p>
      </div>

      {state.me.isAdmin && <RemovalRequests notify={notify} />}

      <ToneSetting value={me.user.roast} onSaved={reloadMe} notify={notify} />


      <div className="section-head"><h2>Compte</h2></div>
      <div className="stack">
        <p className="muted small">Connecté·e en tant que {me.user.username}.</p>
        <button className="btn ghost" onClick={async () => { await api("auth/logout", { body: {} }); location.reload(); }}>Me déconnecter</button>
        {state.me.isAdmin ? (
          <button className="btn ghost" onClick={() => setDanger("delete-group")}>Supprimer ce groupe</button>
        ) : (
          <button className="btn ghost" onClick={() => setDanger("leave")}>Quitter ce groupe</button>
        )}
        <button className="btn ghost" onClick={() => setDanger("delete-account")}>Supprimer mon compte</button>
        {danger && (
          <div className="panel stack">
            <p><b>
              {danger === "leave" && "Quitter le groupe ? Tes cartes et celles où tu apparais seront supprimées."}
              {danger === "delete-group" && "Supprimer le groupe, toutes ses cartes et toutes ses photos ? C'est définitif."}
              {danger === "delete-account" && "Supprimer ton compte, tes cartes et toutes les cartes où tu apparais, dans tous tes groupes ? C'est définitif."}
            </b></p>
            {danger === "delete-account" && <label>Mot de passe<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>}
            {err && <div className="error">{err}</div>}
            <div className="row">
              <button className="btn" onClick={doDanger}>Confirmer</button>
              <button className="btn ghost" onClick={() => setDanger("")}>Annuler</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function RemovalRequests({ notify }: { notify: (m: string) => void }) {
  const [list, setList] = useState<any[] | null>(null);
  const load = useCallback(() => api<{ requests: any[] }>("removals").then((r) => setList(r.requests)).catch(() => setList([])), []);
  useEffect(() => {
    load();
  }, [load]);
  if (!list) return null;
  return (
    <>
      <div className="section-head"><h2>Demandes de retrait</h2><span className="muted small">{list.length}</span></div>
      {list.length === 0 ? (
        <p className="muted small">Aucune demande en attente.</p>
      ) : (
        <div className="stack">
          {list.map((r) => (
            <div key={r.id} className="panel stack small">
              <p>{r.description}</p>
              {r.where && <p className="muted">Lieu et date : {r.where}</p>}
              {r.contact && <p className="muted">Contact : {r.contact}</p>}
              <p className="muted">Reçue {timeAgo(r.at)}. Retrouve la carte dans l'album du groupe, supprime-la, puis clôture la demande.</p>
              <button className="btn small dark" onClick={async () => { await api("removals/close", { body: { id: r.id } }); notify("Demande clôturée."); load(); }}>Clôturer</button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
