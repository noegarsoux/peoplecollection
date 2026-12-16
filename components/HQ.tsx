"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FILM_MAX, MAX_LEVEL, RARITIES, TYPES } from "@/lib/game";
import type { HomeSummary } from "@/lib/home";
import { SocBoards } from "@/src/social/ui/SocBoards";
import { SocCollections } from "@/src/social/ui/SocCollections";
import { SocFeed } from "@/src/social/ui/SocFeed";
import { SocMarket } from "@/src/social/ui/SocMarket";
import { SocParties } from "@/src/social/ui/SocParties";
import { SocPrivacy } from "@/src/social/ui/SocPrivacy";
import { type GroupState, HubContext, type HubCtx, messageOf, statusOf, tradable } from "@/src/social/ui/SocShared";
import "@/src/social/ui/hub.css";
import { HQ_SECTIONS, type HqSection } from "./nav";
import { ToneSetting } from "./ToneChoice";
import type { Me, State } from "./types";
import { TCard, api, timeAgo } from "./ui";

type Props = {
  state: State;
  me: Me;
  section: HqSection;
  onSection: (s: HqSection) => void;
  home: HomeSummary | null;
  refresh: () => Promise<void>;
  reloadMe: () => Promise<void>;
  notify: (m: string) => void;
  open: (cardId: string) => void;
};

/**
 * Onglet QG : tout ce qui concerne les autres joueurs du groupe.
 * Les écrans viennent du module social (src/social/ui) ; ici on leur fournit l'état
 * déjà chargé par l'app (HubContext) au lieu d'une page à part.
 * Pour ajouter une section : HQ_SECTIONS dans components/nav.ts, puis un cas ci-dessous.
 */
export function HQ({ state, me, section, onSection, home, refresh, reloadMe, notify, open }: Props) {
  const gid = state.group.id;
  const errorText = useCallback((e: unknown) => {
    if (statusOf(e) === 401) location.reload();
    return messageOf(e);
  }, []);
  const hub = useMemo<HubCtx>(
    () => ({ gid, me: { id: state.me.id, username: state.me.username }, state: state as unknown as GroupState, reloadState: refresh, notify, errorText, openCard: open }),
    [gid, state, refresh, notify, errorText, open],
  );
  const incoming = state.trades.filter((t) => t.to === state.me.id && t.status === "pending").length;
  const consent = home?.consent ?? 0;
  const badge: Partial<Record<HqSection, number>> = { echanges: incoming, reglages: consent };

  const invite = async () => {
    const text = `Rejoins mon groupe « ${state.group.name} » sur People Collection : ${location.origin} · code ${state.group.code}`;
    try {
      await navigator.clipboard.writeText(text);
      notify("Invitation copiée.");
    } catch {
      notify(`Code du groupe : ${state.group.code}`);
    }
  };

  return (
    <HubContext.Provider value={hub}>
      <div className="stack hq">
        <section className="capture-hero hq-hero">
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
            <h2>{state.group.name}</h2>
            <button className="btn small" onClick={invite}>Inviter</button>
          </div>
          <p className="small">
            {state.members.length} joueur{state.members.length > 1 ? "s" : ""} · {state.cards.length} carte{state.cards.length > 1 ? "s" : ""} · code <b style={{ letterSpacing: ".08em" }}>{state.group.code}</b>
          </p>
        </section>

        <div className="chips hq-nav" role="group" aria-label="Sections du QG">
          {HQ_SECTIONS.map((s) => (
            <button key={s.id} type="button" className="chip" aria-pressed={section === s.id} onClick={() => onSection(s.id)}>
              {s.label}
              {badge[s.id] ? <span className="chip-badge" aria-label={`${badge[s.id]} à voir`}>{badge[s.id]}</span> : null}
            </button>
          ))}
        </div>

        {consent > 0 && section !== "reglages" && (
          <button type="button" className="item hq-alert" onClick={() => onSection("reglages")}>
            <span>
              <b>{consent > 1 ? `${consent} cartes attendent ton accord` : "Une carte attend ton accord"}</b>
              <span className="muted small" style={{ display: "block" }}>Quelqu'un t'a capturé·e. Elle reste cachée tant que tu n'as pas tranché.</span>
            </span>
            <span className="tag">Voir</span>
          </button>
        )}

        {section === "fil" && <SocFeed key={gid} />}
        {section === "classements" && <SocBoards key={gid} />}
        {section === "echanges" && <Exchanges key={gid} state={state} refresh={refresh} notify={notify} />}
        {section === "soirees" && <SocParties key={gid} />}
        {section === "joueurs" && <SocCollections key={gid} />}
        {section === "reglages" && <Settings key={gid} state={state} me={me} reloadMe={reloadMe} notify={notify} />}
      </div>
    </HubContext.Provider>
  );
}

// --- Échanges ----------------------------------------------------------------

const TRADE_STATUS: Record<string, string> = { accepted: "Accepté", declined: "Refusé", cancelled: "Annulé", failed: "Impossible" };

function Exchanges({ state, refresh, notify }: { state: State; refresh: () => Promise<void>; notify: (m: string) => void }) {
  const [builder, setBuilder] = useState(false);
  const names = Object.fromEntries(state.members.map((m) => [m.userId, m.username]));
  if (builder)
    return (
      <TradeBuilder
        state={state}
        onDone={() => {
          setBuilder(false);
          refresh();
          notify("Proposition envoyée.");
        }}
        onCancel={() => setBuilder(false)}
      />
    );
  const past = state.trades.filter((t) => t.status !== "pending").slice(0, 10);
  return (
    <div className="stack">
      <div className="item">
        <span>
          <b>Échange direct</b>
          <span className="muted small" style={{ display: "block" }}>Choisis un joueur, ses cartes, les tiennes, et des jetons pour faire passer la pilule.</span>
        </span>
        <button className="btn small" onClick={() => setBuilder(true)}>Proposer</button>
      </div>
      <SocMarket />
      {past.length > 0 && (
        <>
          <h3 className="soc-sub">Historique</h3>
          <div className="list">
            {past.map((t) => (
              <div className="item" key={t.id}>
                <span className="small">{t.from === state.me.id ? `Vers ${names[t.to] ?? "?"}` : `De ${names[t.from] ?? "?"}`} · {t.give.length + t.take.length} carte{t.give.length + t.take.length > 1 ? "s" : ""}{t.resolvedAt ? ` · ${timeAgo(t.resolvedAt)}` : ""}</span>
                <span className="small"><b>{TRADE_STATUS[t.status] ?? t.status}</b></span>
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
  // Une carte qui attend l'accord de la personne photographiée, ou signalée, ne s'échange pas.
  const mine = state.cards.filter((c) => c.ownerId === state.me.id && tradable(c));
  const theirs = state.cards.filter((c) => c.ownerId === to && tradable(c));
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
      {mine.length ? <div className="grid">{mine.map((c) => <TCard key={c.id} card={c} selected={give.includes(c.id)} onClick={() => toggle(give, setGive, c.id)} />)}</div> : <p className="muted">Tu n'as pas encore de carte à échanger.</p>}
      <label>Et des jetons (tu en as {state.member.coins})<input type="number" inputMode="numeric" min={0} max={state.member.coins} value={coinsGive} onChange={(e) => setCG(Math.max(0, +e.target.value))} /></label>
      <h3>Tu demandes</h3>
      {theirs.length ? <div className="grid">{theirs.map((c) => <TCard key={c.id} card={c} selected={take.includes(c.id)} onClick={() => toggle(take, setTake, c.id)} />)}</div> : <p className="muted">Ce joueur n'a pas de carte à échanger.</p>}
      <label>Et des jetons<input type="number" inputMode="numeric" min={0} value={coinsTake} onChange={(e) => setCT(Math.max(0, +e.target.value))} /></label>
      <label>Un petit mot (optionnel)<input value={message} onChange={(e) => setMessage(e.target.value)} maxLength={140} /></label>
      {err && <div className="error">{err}</div>}
      <button className="btn block" disabled={!give.length && !take.length} onClick={send}>Envoyer la proposition</button>
    </div>
  );
}

// --- Réglages : vie privée, ton, règles, compte --------------------------------

function Settings({ state, me, reloadMe, notify }: { state: State; me: Me; reloadMe: () => Promise<void>; notify: (m: string) => void }) {
  const [danger, setDanger] = useState<"" | "leave" | "delete-group" | "delete-account">("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const admin = state.members.find((m) => m.userId === state.group.ownerId)?.username ?? "le créateur du groupe";
  const doDanger = async () => {
    setErr("");
    try {
      if (danger === "leave") await api("groups/leave", { body: { groupId: state.group.id } });
      if (danger === "delete-group") await api("groups/delete", { body: { groupId: state.group.id } });
      if (danger === "delete-account") {
        await api("me/delete", { body: { password } });
        location.assign("/");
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
    <div className="stack">
      <SocPrivacy />

      <div>
        <ToneSetting value={me.user.roast} onSaved={reloadMe} notify={notify} />
      </div>

      {state.me.isAdmin && <div><RemovalRequests notify={notify} /></div>}

      <div>
        <div className="section-head"><h2>Règles du jeu</h2></div>
        <div className="panel stack small">
          <p><b>Raretés :</b> {RARITIES.map((r) => r.label).join(", ")}. L'aura de la photo (énergie, mise en scène) augmente les chances. 6 % des cartes sortent en holo (+5 % de stats).</p>
          <p><b>Types :</b> chacun bat le suivant (dégâts ×1,5) : {TYPES.join(" › ")} › {TYPES[0]}.</p>
          <p><b>Combats :</b> 3 contre 3, au tour par tour : toi et ton adversaire choisissez en même temps (capacité, garde ou changement). La hype monte avec les coups et débloque le Moment de gloire. Contre les bots, contre l'équipe de défense d'un pote, ou en duel en direct. Les cartes gagnent de l'XP et montent jusqu'au niveau {MAX_LEVEL} (+4 % de stats par niveau).</p>
          <p><b>Jetons :</b> bonus quotidien, captures, combats, quêtes. Ils servent à entraîner les cartes et à pimenter les échanges.</p>
          <p><b>Pellicule :</b> {FILM_MAX} photos max, une de plus toutes les 2 heures.</p>
          <p><b>Photos :</b> prises ici, en direct, jamais importées. Visibles uniquement par les membres du groupe, jamais publiques. Un pote donne son accord avant la photo. Un·e inconnu·e se photographie dans un lieu public, jamais un enfant, jamais une personne en détresse, et si la personne refuse, pas de carte.</p>
          <p><b>Retrait :</b> la personne photographiée, le créateur, le propriétaire de la carte et l'admin peuvent supprimer une carte, photo comprise. N'importe qui peut signaler une photo pour la masquer tout de suite. Sans compte, la demande de retrait se fait sur <a href="/retrait">{typeof location !== "undefined" ? location.host : ""}/retrait</a> et arrive chez l'admin, {admin}.</p>
        </div>
      </div>

      <div>
        <div className="section-head"><h2>Compte</h2></div>
        <div className="stack">
          <p className="muted small">Connecté·e en tant que {me.user.username}.</p>
          <button className="btn ghost" onClick={async () => { await api("auth/logout", { body: {} }); location.assign("/"); }}>Me déconnecter</button>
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
