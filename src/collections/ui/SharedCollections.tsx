"use client";
import { useEffect, useState } from "react";
import { api, TCard, type ClientCard } from "@/components/ui";
import type { CollectionView, GoalView } from "../view";

type Data = {
  collections: CollectionView[];
  soon: CollectionView[];
  goals: GoalView[];
  rules: { birthPersons: number; birthCapturers: number; maxUnlinkedPerCapturerPerDay: number; tiers: { persons: number; label: string; coins: number }[]; complete: { coins: number }; goalEveryone: number; goalPerPerson: number };
};

const FACET_LABEL: Record<string, string> = { metier: "Métier", action: "Action", tenue: "Tenue", lieu: "Lieu", objet: "Objet", combo: "Combo" };

function Bar({ value, max }: { value: number; max: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((value / Math.max(1, max)) * 100)));
  return (
    <div className="col-track" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className="col-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function timeLeft(end: number) {
  const h = Math.max(0, Math.round((end - Date.now()) / 3_600_000));
  return h >= 48 ? `${Math.round(h / 24)} jours` : `${h} h`;
}

/**
 * Objectifs coopératifs de la semaine + collections partagées du groupe.
 * `part` permet de n'afficher qu'une moitié : les objectifs vont dans l'onglet Quêtes,
 * les collections dans l'onglet Collection. Sans `part`, tout s'affiche.
 */
export function SharedCollections({ gid, cards, open, part }: { gid: string; cards: ClientCard[]; open: (cardId: string) => void; part?: "goals" | "collections" }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState<CollectionView | null>(null);

  useEffect(() => {
    let alive = true;
    api<Data>(`collections?g=${gid}`)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setErr(e.message));
    return () => {
      alive = false;
    };
  }, [gid, cards.length]);

  if (err) return null;
  if (!data) return null;
  const byId = new Map(cards.map((c) => [c.id, c]));
  const showGoals = part !== "collections";
  const showCollections = part !== "goals";
  if (!showCollections && data.goals.length === 0) return null;

  return (
    <section className="stack" style={part === "goals" ? undefined : { margin: part ? "22px 0" : "0 0 22px" }}>
      {showGoals && data.goals.length > 0 && (
        <div className="panel stack">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3>Objectifs du groupe</h3>
            <span className="muted small">encore {timeLeft(data.goals[0].end)}</span>
          </div>
          <p className="muted small">Tout le groupe chasse ensemble. Objectif atteint : +{data.rules.goalEveryone} jetons pour chacun, +{data.rules.goalPerPerson} par personne que tu as apportée.</p>
          {data.goals.map((g) => (
            <div key={g.id} className="col-goal">
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <b>{g.title}</b>
                <span className="tag">{g.done ? "Atteint" : `${g.progress}/${g.target}`}</span>
              </div>
              <span className="muted small">{g.blurb}{g.mine ? ` Toi : ${g.mine}.` : ""}</span>
              <Bar value={g.progress} max={g.target} />
            </div>
          ))}
        </div>
      )}

      {showCollections && (
        <>
      <div className="section-head">
        <h2>Collections partagées</h2>
      </div>
      {data.collections.length === 0 ? (
        <p className="muted small">
          Quand {data.rules.birthPersons} personnes différentes, capturées par au moins {data.rules.birthCapturers} joueurs, partagent un même trait (métier, action, tenue, lieu, objet), une collection s'ouvre pour tout le groupe.
        </p>
      ) : (
        <div className="col-list">
          {data.collections.map((c) => (
            <button key={c.id} className="col-item" onClick={() => setSel(c)}>
              <span className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <b>{c.name}</b>
                <span className="tag">{c.complete ? "Complète" : c.tierLabel}</span>
              </span>
              <span className="muted small">{c.blurb}</span>
              <span className="small">{c.persons} personnes{c.next ? `, prochain palier ${c.next.label} à ${c.next.persons}` : ""}</span>
              {c.next && <Bar value={c.persons} max={c.next.persons} />}
            </button>
          ))}
        </div>
      )}
      {data.soon.length > 0 && (
        <div className="chips">
          {data.soon.slice(0, 8).map((c) => (
            <span key={c.id} className="chip" title={c.blurb}>
              Bientôt : {c.name} ({c.persons}/{data.rules.birthPersons})
            </span>
          ))}
        </div>
      )}
        </>
      )}

      {sel && (
        <div className="sheet-bg" onClick={() => setSel(null)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={sel.name}>
            <button className="btn ghost sheet-close" onClick={() => setSel(null)}>Fermer</button>
            <div className="stack" style={{ gap: 6 }}>
              <span className="tag">{FACET_LABEL[sel.facet] ?? sel.facet}{sel.free ? " · inventée par l'IA" : ""}</span>
              <h2>{sel.name}</h2>
              <p className="muted">{sel.blurb}</p>
            </div>
            <div className="kpis">
              <div className="kpi"><b>{sel.persons}</b><span className="small muted">personnes</span></div>
              <div className="kpi"><b>{sel.complete ? "100 %" : sel.tierLabel}</b><span className="small muted">palier</span></div>
              <div className="kpi"><b>{sel.mine}</b><span className="small muted">apportées par toi</span></div>
            </div>
            {sel.next && (
              <div className="stack" style={{ gap: 6 }}>
                <span className="small">Prochain palier : {sel.next.label}, {sel.next.persons} personnes différentes. Chaque contributeur est payé.</span>
                <Bar value={sel.persons} max={sel.next.persons} />
              </div>
            )}
            {sel.contributors.length > 0 && (
              <p className="small"><b>Contributeurs :</b> {sel.contributors.map((c) => `${c.name} (${c.persons})`).join(", ")}</p>
            )}
            {sel.missing.length > 0 && (
              <p className="small"><b>Pas encore dedans :</b> {sel.missing.join(", ")}. Il suffit de les prendre sur le fait.</p>
            )}
            <div className="stack" style={{ gap: 4 }}>
              {sel.people.map((p, i) => (
                <span key={i} className="small">
                  {p.counted ? "✓" : "·"} {p.nickname}, par {p.capturer}
                  {p.cardIds.length > 1 ? ` (${p.cardIds.length} photos, compte une fois)` : ""}
                  {!p.counted ? " (ne compte pas : limite du jour)" : ""}
                </span>
              ))}
            </div>
            <div className="grid">
              {sel.cardIds.map((id) => byId.get(id)).filter(Boolean).map((c) => (
                <TCard key={c!.id} card={c!} onClick={() => { setSel(null); open(c!.id); }} />
              ))}
            </div>
            <p className="muted small">
              On compte des personnes, pas des photos : la même personne sous trois angles compte une fois. Personnes sans compte dans le groupe : {data.rules.maxUnlinkedPerCapturerPerDay} max par joueur et par jour dans une collection.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
