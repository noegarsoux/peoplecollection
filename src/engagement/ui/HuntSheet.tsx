"use client";
import { useCallback, useEffect, useState } from "react";
import { Sheet, api, timeAgo, type ClientCard } from "@/components/ui";
import { TYPES, TYPE_INFO } from "@/lib/game";
import s from "./hunt.module.css";

/** Réponse de GET /api/engagement/state (voir service.ts). */
export type HuntState = {
  today: string;
  potedex: {
    have: number;
    total: number;
    pct: number;
    missing: string[];
    members: { uid: string; name: string; mine: boolean; count: number; firstBy: string | null; lastAt: number | null; cardId: string | null }[];
    guests: { key: string; name: string; count: number; mine: boolean; cardId: string | null }[];
    ranking: { uid: string; name: string; have: number }[];
    milestones: { pct: number; coins: number; paid: boolean }[];
  };
  street: { slots: Record<string, number>; rarities: string[]; total: number; have: number };
  wanted: { day: string; targets: { uid: string; name: string; reward: number; text: string; days: number; hunters: string[]; mineClaimed: boolean; isMe: boolean }[] };
  bounties: { id: string; posterId: string; targetId: string; amount: number; motive: string; status: string; expiresAt: number; createdAt: number; poster: string; target: string; hunter: string | null }[];
  streak: { count: number; best: number; inDanger: boolean; milestones: { days: number; coins: number }[] };
  funny: { cardId: string; score: number }[];
  lastWeekly: string | null;
  inbox: { id: string; at: number; kind: string; text: string; cardId?: string }[];
  unread: number;
  prefs: { wantedOptOut: boolean; muted: string[] };
  notifLabels: Record<string, string>;
  motives: string[];
  bountyLimits: { min: number; max: number; hours: number };
  push: { publicKey: string | null };
  reactions: string[];
  consent: string;
};
type Recap = {
  day: string;
  live: boolean;
  latest: boolean;
  title: string;
  group: string;
  captures: number;
  people: number;
  hunters: number;
  awards: { id: string; emoji: string; title: string; who: string; line: string; cardId?: string }[];
  empty: string | null;
};
type Tab = "dex" | "wanted" | "drole" | "recap" | "alertes";

type Props = {
  gid: string;
  meId: string;
  cards: ClientCard[];
  members: { userId: string; username: string }[];
  coins: number;
  onClose: () => void;
  openCard: (id: string) => void;
  refresh: () => Promise<void>;
  notify: (m: string) => void;
  initialTab?: Tab;
};

export default function HuntSheet(p: Props) {
  const [tab, setTab] = useState<Tab>(p.initialTab ?? "dex");
  const [st, setSt] = useState<HuntState | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      setSt(await api<HuntState>(`engagement/state?g=${p.gid}`));
    } catch (e: any) {
      setErr(e.message);
    }
  }, [p.gid]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (tab === "alertes" && st?.unread) api("engagement/inbox/read", { body: { groupId: p.gid } }).catch(() => {});
  }, [tab, st?.unread, p.gid]);

  const byId = Object.fromEntries(p.cards.map((c) => [c.id, c]));
  const tabs: [Tab, string][] = [
    ["dex", "Potédex"],
    ["wanted", "Recherchés"],
    ["drole", "Les plus drôles"],
    ["recap", "Récap"],
    ["alertes", "Alertes"],
  ];

  return (
    <Sheet onClose={p.onClose} label="Chasse">
      <div className={s.head}>
        <span className={s.kicker}>Chasse</span>
        <span className={s.big}>{st ? `${st.potedex.have}/${st.potedex.total} du groupe capturés` : "…"}</span>
      </div>
      <div className={s.tabs} role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} className={s.tab} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {label}
            {id === "alertes" && st?.unread ? <span className={s.dot}>{st.unread}</span> : null}
            {id === "wanted" && st?.wanted.targets.some((t) => t.isMe) ? <span className={s.dot}>!</span> : null}
          </button>
        ))}
      </div>
      {err && <div className="error">{err}</div>}
      {!st ? (
        <div className="loader"><div className="spin" /></div>
      ) : tab === "dex" ? (
        <Potedex st={st} byId={byId} meId={p.meId} openCard={p.openCard} />
      ) : tab === "wanted" ? (
        <Wanted st={st} {...p} reload={load} />
      ) : tab === "drole" ? (
        <Funny st={st} byId={byId} openCard={p.openCard} />
      ) : tab === "recap" ? (
        <RecapView gid={p.gid} openCard={p.openCard} />
      ) : (
        <Alerts st={st} gid={p.gid} reload={load} openCard={p.openCard} notify={p.notify} />
      )}
    </Sheet>
  );
}

// --- Potédex ------------------------------------------------------------------------

function Thumb({ card }: { card?: ClientCard }) {
  const ok = card?.photo && card.photo !== "hidden";
  return <div className={s.thumb} style={ok ? { backgroundImage: `url("${card!.photo}")` } : undefined}>{!ok && <span className={s.silhouette}>?</span>}</div>;
}

function Potedex({ st, byId, meId, openCard }: { st: HuntState; byId: Record<string, ClientCard>; meId: string; openCard: (id: string) => void }) {
  const d = st.potedex;
  const myRank = d.ranking.findIndex((r) => r.uid === meId);
  const ahead = myRank > 0 ? d.ranking[myRank - 1] : null;
  return (
    <div className="stack">
      <div className="stack" style={{ gap: 6 }}>
        <div className={s.progress}><span style={{ width: `${d.pct}%` }} /></div>
        <div className={s.steps}>
          {d.milestones.map((m) => (
            <span key={m.pct} className={m.paid ? s.paid : ""}>{m.pct} % · {m.coins} j{m.paid ? " ✓" : ""}</span>
          ))}
        </div>
        <p className="small muted">
          {d.missing.length === 0
            ? "Tu possèdes tout le groupe. Il va falloir agrandir le groupe, ou ta conscience."
            : d.missing.length === 1
              ? d.missing[0] === meId
                ? "Il ne te manque plus que toi. Un selfie, et tu possèdes tout le groupe."
                : `Il ne te manque plus que ${d.members.find((m) => m.uid === d.missing[0])?.name}. Une personne entre toi et la gloire.`
              : `Il te manque ${d.missing.length} personnes. Elles dorment tranquilles. Pour l'instant.`}
          {ahead ? ` ${ahead.name} te devance avec ${ahead.have}.` : ""}
        </p>
      </div>

      <div className={s.dex}>
        {d.members.map((m) => {
          const card = m.cardId ? byId[m.cardId] : undefined;
          return (
            <button key={m.uid} className={`${s.tile} ${m.mine ? s.got : s.missing}`} onClick={() => card && openCard(card.id)}>
              <div style={{ position: "relative" }}>
                <Thumb card={m.mine ? card : undefined} />
                {m.count > 0 && <span className={s.count}>×{m.count}</span>}
              </div>
              <span className={s.tname}>{m.uid === meId ? `${m.name} (toi)` : m.name}</span>
              <span className={s.tsub}>{m.mine ? "Capturé·e" : m.count ? `Chez ${m.firstBy} & co` : "Jamais capturé·e"}</span>
            </button>
          );
        })}
      </div>

      <div className="section-head"><h3>Classement du Potédex</h3></div>
      <div className={s.rank}>
        {d.ranking.map((r, i) => (
          <div key={r.uid} className={`${s.rankRow} ${r.uid === meId ? s.me : ""}`}>
            <span>{i === 0 ? "👑" : `${i + 1}.`}</span>
            <span>{r.name}</span>
            <span>{r.have}/{d.total}</span>
          </div>
        ))}
      </div>

      <div className="section-head"><h3>Dex de la rue · {st.street.have}/{st.street.total}</h3></div>
      <p className="small muted">Les inconnu·es, rangé·es par archétype et rareté, jamais par personne. Une carte compte si la personne a dit oui (bonus culot) ou si sa photo n'est pas gardée.</p>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(80px, auto) repeat(6, 1fr)", gap: 4, fontSize: 11, fontWeight: 800, alignItems: "center" }}>
        <span />
        {["C", "PC", "R", "É", "L", "M"].map((r) => <span key={r} style={{ textAlign: "center" }}>{r}</span>)}
        {TYPES.map((t) => (
          <div key={t} style={{ display: "contents" }}>
            <span style={{ color: TYPE_INFO[t].color }}>{t}</span>
            {st.street.rarities.map((r) => {
              const n = st.street.slots[`${t}:${r}`] ?? 0;
              return <span key={r} title={`${t} · ${r}`} style={{ height: 26, borderRadius: 6, background: n ? TYPE_INFO[t].color : "var(--panel-2)", color: "#fff", display: "grid", placeItems: "center" }}>{n > 1 ? n : ""}</span>;
            })}
          </div>
        ))}
      </div>

      {d.guests.length > 0 && (
        <>
          <div className="section-head"><h3>Invité·es</h3></div>
          <p className="small muted">Des gens hors du groupe. Ils ne comptent pas dans le Potédex : invite-les dans le groupe pour qu'ils puissent gérer leur carte eux-mêmes (et rejoindre la chasse).</p>
          <div className={s.dex}>
            {d.guests.map((g) => (
              <button key={g.key} className={`${s.tile} ${g.mine ? s.got : s.missing}`} onClick={() => g.cardId && byId[g.cardId] && openCard(g.cardId)}>
                <div style={{ position: "relative" }}>
                  <Thumb card={g.cardId ? byId[g.cardId] : undefined} />
                  <span className={s.count}>×{g.count}</span>
                </div>
                <span className={s.tname}>{g.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// --- Avis de recherche et primes ------------------------------------------------------------

function Wanted({ st, gid, meId, members, coins, refresh, notify, reload }: { st: HuntState; reload: () => Promise<void> } & Props) {
  const [target, setTarget] = useState("");
  const [amount, setAmount] = useState(50);
  const [motive, setMotive] = useState(st.motives[0]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const active = st.bounties.filter((b) => b.status === "active");
  const mine = st.bounties.filter((b) => b.status !== "active");
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setErr("");
    setBusy(true);
    try {
      await fn();
      notify(ok);
      await Promise.all([reload(), refresh()]);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const hoursLeft = (t: number) => Math.max(0, Math.round((t - Date.now()) / 3600_000));

  return (
    <div className="stack">
      <div className="section-head"><h3>Avis de recherche du jour</h3></div>
      {st.wanted.targets.length === 0 ? (
        <p className="muted">Pas d'avis aujourd'hui (il faut au moins 3 membres qui acceptent d'être recherchés).</p>
      ) : (
        st.wanted.targets.map((t) => (
          <div key={t.uid} className={s.poster}>
            <span className={s.kicker}>Wanted</span>
            <span className={s.who}>{t.isMe ? "Toi." : t.name}</span>
            <span className="small">{t.text}</span>
            <span className={s.reward}>{t.reward} jetons</span>
            <span className="small muted">
              {t.isMe
                ? "Si personne ne te capture d'ici 6h, tu touches une prime de cavale."
                : t.hunters.length
                  ? `Déjà pris·e par ${t.hunters.join(", ")}.${t.hunters.length < 2 && !t.mineClaimed ? " Le 2e touche encore la moitié." : ""}`
                  : `Pas capturé·e depuis ${t.days} jour${t.days > 1 ? "s" : ""}. Premier arrivé, premier payé.`}
            </span>
            {t.mineClaimed && <span className={s.stamp}>ENCAISSÉ</span>}
          </div>
        ))
      )}

      <p className="small muted">{st.consent} Pour qu'une prime compte, choisis la personne dans « C'est un joueur du groupe ? » au moment de la capture.</p>

      <div className="section-head"><h3>Contrats en cours</h3></div>
      {active.length === 0 ? (
        <p className="muted">Aucun contrat. Le groupe est étrangement paisible.</p>
      ) : (
        <div className="list">
          {active.map((b) => (
            <div key={b.id} className="item">
              <div>
                <b>{b.targetId === meId ? "Ta tête" : b.target}</b> · {b.amount} jetons
                <div className="small muted">« {b.motive} » · par {b.posterId === meId ? "toi" : b.poster} · encore {hoursLeft(b.expiresAt)} h</div>
              </div>
              {b.posterId === meId && (
                <button className="btn ghost small" disabled={busy} onClick={() => act(() => api("engagement/bounties/cancel", { body: { groupId: gid, id: b.id } }), "Contrat annulé, jetons remboursés.")}>
                  Annuler
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="panel stack">
        <h3>Mettre une tête à prix</h3>
        <label>
          Cible
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Choisir quelqu'un du groupe</option>
            {members.filter((m) => m.userId !== meId).map((m) => <option key={m.userId} value={m.userId}>{m.username}</option>)}
          </select>
        </label>
        <label>
          Motif
          <select value={motive} onChange={(e) => setMotive(e.target.value)}>
            {st.motives.map((m) => <option key={m}>{m}</option>)}
          </select>
        </label>
        <label>
          Prime : {amount} jetons
          <input type="range" min={st.bountyLimits.min} max={Math.max(st.bountyLimits.min, Math.min(st.bountyLimits.max, coins))} step={10} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </label>
        <p className="small muted">Les jetons sont bloqués {st.bountyLimits.hours} h. Personne ne la capture ? Tu es remboursé·e, et ta cible touche une prime de cavale.</p>
        {err && <div className="error">{err}</div>}
        <button className="btn" disabled={!target || busy || coins < amount} onClick={() => act(() => api("engagement/bounties", { body: { groupId: gid, targetId: target, amount, motive } }), "Contrat posé. Que la chasse commence.")}>
          Poser le contrat
        </button>
      </div>

      {mine.length > 0 && (
        <>
          <div className="section-head"><h3>Historique</h3></div>
          <div className="list">
            {mine.map((b) => (
              <div key={b.id} className="item small">
                <span>{b.target} · {b.amount} j · {b.status === "claimed" ? `rempli par ${b.hunter}` : b.status === "expired" ? "expiré (cavale réussie)" : "annulé"}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <label className="row" style={{ alignItems: "start", gap: 10, display: "flex", fontWeight: 400 }}>
        <input
          type="checkbox"
          checked={st.prefs.wantedOptOut}
          onChange={(e) => act(() => api("engagement/prefs", { body: { groupId: gid, wantedOptOut: e.target.checked } }), e.target.checked ? "Tu n'apparaîtras plus dans les avis de recherche." : "Tu peux de nouveau être recherché·e.")}
          style={{ width: 22, height: 22, flex: "none", marginTop: 2 }}
        />
        <span>Ne jamais me mettre dans les avis de recherche ni sous contrat (les contrats en cours sur moi sont annulés et remboursés).</span>
      </label>
    </div>
  );
}

// --- Les plus drôles -----------------------------------------------------------------------

function Funny({ st, byId, openCard }: { st: HuntState; byId: Record<string, ClientCard>; openCard: (id: string) => void }) {
  const weekly = st.lastWeekly ? byId[st.lastWeekly] : null;
  const list = st.funny.filter((f) => byId[f.cardId]);
  return (
    <div className="stack">
      <p className="small muted">Réagis avec 😂 💀 🔥 👑 sur les cartes des autres. Chaque palier de drôlerie paie la personne qui a pris la photo, et un peu la star. La personne sur la photo peut la retirer des classements quand elle veut.</p>
      {weekly && (
        <button className={s.award} style={{ background: "none", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer" }} onClick={() => openCard(weekly.id)}>
          <span className={s.emo}>🏆</span>
          <span>
            <span className={s.t}>Photo de la semaine dernière</span>
            <br />
            <span className={s.w}>{weekly.nickname} · « {weekly.title} »</span>
          </span>
        </button>
      )}
      {list.length === 0 ? (
        <p className="muted">Personne n'a encore ri. Soit vos photos sont nulles, soit vous êtes morts à l'intérieur.</p>
      ) : (
        <div className={s.dex}>
          {list.map((f, i) => {
            const c = byId[f.cardId];
            return (
              <button key={f.cardId} className={`${s.tile} ${s.got}`} onClick={() => openCard(c.id)}>
                <div style={{ position: "relative" }}>
                  <Thumb card={c} />
                  <span className={s.count}>{i === 0 ? "💀 " : ""}{f.score} pts</span>
                </div>
                <span className={s.tname}>{c.nickname}</span>
                <span className={s.tsub}>{c.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// --- Récap de soirée -------------------------------------------------------------------------

function RecapView({ gid, openCard }: { gid: string; openCard: (id: string) => void }) {
  const [r, setR] = useState<Recap | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [sharing, setSharing] = useState(false);
  useEffect(() => {
    setR(null);
    api<Recap>(`engagement/recap?g=${gid}${day ? `&day=${day}` : ""}`).then(setR, (e) => setErr(e.message));
  }, [gid, day]);
  const shift = (n: number) => {
    if (!r) return;
    const d = new Date(`${r.day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    setDay(d.toISOString().slice(0, 10));
  };
  const share = async () => {
    if (!r) return;
    setSharing(true);
    try {
      const res = await fetch(`/api/engagement/recap-image?g=${gid}&day=${r.day}`, { cache: "no-store" });
      const blob = await res.blob();
      const file = new File([blob], `recap-${r.day}.png`, { type: "image/png" });
      const text = `${r.title} — ${r.captures} captures, ${r.people} victimes.\n${r.awards.map((a) => `${a.emoji} ${a.title} : ${a.who}`).join("\n")}`;
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text });
      else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
      }
    } catch (e: any) {
      if (e?.name !== "AbortError") setErr("Partage impossible sur cet appareil.");
    } finally {
      setSharing(false);
    }
  };
  if (err) return <div className="error">{err}</div>;
  if (!r) return <div className="loader"><div className="spin" /></div>;
  const date = new Date(`${r.day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="stack">
      <div style={{ display: "grid", gridTemplateColumns: "auto 1fr auto", gap: 8, alignItems: "center" }}>
        <button className="btn ghost small" onClick={() => shift(-1)} aria-label="Nuit précédente">←</button>
        <span className="small" style={{ textAlign: "center" }}><b>Nuit du {date}</b>{r.live ? " · en cours" : ""}</span>
        <button className="btn ghost small" onClick={() => shift(1)} disabled={r.latest} aria-label="Nuit suivante">→</button>
      </div>
      <h3>{r.title}</h3>
      <div className="small"><b>{r.captures}</b> captures · <b>{r.people}</b> victimes · <b>{r.hunters}</b> chasseurs</div>
      {r.empty ? (
        <p className="muted">{r.empty}</p>
      ) : (
        <div className={s.awards}>
          {r.awards.map((a) => (
            <div key={a.id} className={s.award} onClick={() => a.cardId && openCard(a.cardId)} style={a.cardId ? { cursor: "pointer" } : undefined}>
              <span className={s.emo}>{a.emoji}</span>
              <span>
                <span className={s.t}>{a.title}</span>
                <br />
                <span className={s.w}>{a.who}</span>
                <br />
                <span className="small muted">{a.line}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {!r.empty && (
        <button className="btn" onClick={share} disabled={sharing}>{sharing ? "Préparation…" : "Partager le récap"}</button>
      )}
      <p className="small muted">L'image partagée ne contient aucune photo, seulement les pseudos, les titres des cartes et les chiffres de la nuit.</p>
    </div>
  );
}

// --- Alertes et notifications push ----------------------------------------------------------

function b64ToUint8(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function Alerts({ st, gid, reload, openCard, notify }: { st: HuntState; gid: string; reload: () => Promise<void>; openCard: (id: string) => void; notify: (m: string) => void }) {
  const [pushState, setPushState] = useState<"unsupported" | "off" | "on" | "denied" | "busy">("off");
  const [err, setErr] = useState("");
  const [firstUnread] = useState(st.unread);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !st.push.publicKey) return setPushState("unsupported");
    if (Notification.permission === "denied") return setPushState("denied");
    navigator.serviceWorker.getRegistration("/sw.js").then(async (reg) => setPushState((await reg?.pushManager.getSubscription()) ? "on" : "off"));
  }, [st.push.publicKey]);

  const enable = async () => {
    setErr("");
    setPushState("busy");
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setPushState(perm === "denied" ? "denied" : "off");
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(st.push.publicKey!) }));
      await api("engagement/push/subscribe", { body: { groupId: gid, subscription: sub.toJSON() } });
      setPushState("on");
      notify("Notifications activées. Tu ne dormiras plus jamais tranquille.");
    } catch (e: any) {
      setErr(e.message || "Impossible d'activer les notifications.");
      setPushState("off");
    }
  };
  const disable = async () => {
    setPushState("busy");
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await api("engagement/push/unsubscribe", { body: { groupId: gid, endpoint: sub.endpoint } }).catch(() => {});
      await sub.unsubscribe();
    }
    setPushState("off");
  };
  const toggleKind = async (k: string) => {
    const muted = st.prefs.muted.includes(k) ? st.prefs.muted.filter((x) => x !== k) : [...st.prefs.muted, k];
    await api("engagement/prefs", { body: { groupId: gid, muted } }).catch((e) => setErr(e.message));
    await reload();
  };

  return (
    <div className="stack">
      <div className={s.streak}>
        <span className={`${s.flame} ${st.streak.inDanger ? s.danger : ""}`}>{st.streak.count ? "🔥" : "🪦"}</span>
        <div>
          <b>Série de chasse : {st.streak.count} jour{st.streak.count > 1 ? "s" : ""}</b>
          <div className="small muted">
            {st.streak.inDanger
              ? "En danger : capture quelqu'un avant 6h ou elle meurt."
              : st.streak.count
                ? `Record : ${st.streak.best}. Prochain palier : ${st.streak.milestones.find((m) => m.days > st.streak.count)?.days ?? "∞"} jours.`
                : "Une capture par jour (jusqu'à 6h du matin) pour la faire vivre."}
          </div>
        </div>
      </div>

      <div className="panel stack">
        <b>Notifications sur ce téléphone</b>
        {pushState === "unsupported" ? (
          <p className="small muted">{st.push.publicKey ? "Ce navigateur ne gère pas les notifications. Sur iPhone : ajoute l'app à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis ouvre-la depuis là." : "Les notifications push ne sont pas encore activées sur le serveur."}</p>
        ) : pushState === "denied" ? (
          <p className="small muted">Notifications bloquées dans les réglages du navigateur pour ce site.</p>
        ) : pushState === "on" ? (
          <button className="btn ghost" onClick={disable}>Couper les notifications</button>
        ) : (
          <button className="btn" onClick={enable} disabled={pushState === "busy"}>Activer les notifications</button>
        )}
        {err && <div className="error">{err}</div>}
        <details>
          <summary className="small">Choisir ce qui me réveille</summary>
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {Object.entries(st.notifLabels).map(([k, label]) => (
              <label key={k} className="row small" style={{ fontWeight: 400, gap: 8 }}>
                <input type="checkbox" checked={!st.prefs.muted.includes(k)} onChange={() => toggleKind(k)} style={{ width: 18, height: 18 }} />
                {label}
              </label>
            ))}
          </div>
        </details>
      </div>

      <div className="stack" style={{ gap: 8 }}>
        {st.inbox.length === 0 ? (
          <p className="muted">Rien. Personne ne pense à toi. Pour l'instant.</p>
        ) : (
          st.inbox.map((n, i) => (
            <div key={n.id} className={`${s.notif} ${i < firstUnread ? s.unread : ""}`} onClick={() => n.cardId && openCard(n.cardId)} style={n.cardId ? { cursor: "pointer" } : undefined}>
              <span>{n.text}</span>
              <span className="small muted">{timeAgo(n.at)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
