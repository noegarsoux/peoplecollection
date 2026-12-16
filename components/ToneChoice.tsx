"use client";
// Ton des cartes : avertissement à accepter à la première ouverture, et choix du
// niveau de roast pour les cartes où l'on est soi-même photographié.
import { useState } from "react";
import { api } from "./ui";

export type Tone = "noir" | "sans_pitie";

const OPTIONS: { id: Tone; label: string; pitch: string; sample: string }[] = [
  {
    id: "noir",
    label: "Humour noir",
    pitch: "On te chambre sur ta tenue, ta pose et tes décisions de la soirée. Ça pique, mais tu t'en remets.",
    sample: "« Cause Probable de l'Incendie »",
  },
  {
    id: "sans_pitie",
    label: "Sans pitié",
    pitch: "Roast maximum sur ton style, ta dégaine, ta tête de fin de soirée et ton comportement. Le malaise est le but.",
    sample: "« Coupe de cheveux validée par personne »",
  },
];

function Options({ value, onChange }: { value: Tone; onChange: (t: Tone) => void }) {
  return (
    <div className="stack" role="radiogroup" aria-label="Niveau de roast sur tes cartes">
      {OPTIONS.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className="panel stack"
          onClick={() => onChange(o.id)}
          style={{ textAlign: "left", cursor: "pointer", gap: 6, color: "inherit", font: "inherit", borderColor: value === o.id ? "var(--red)" : undefined }}
        >
          <b>{value === o.id ? "● " : "○ "}{o.label}</b>
          <span className="small">{o.pitch}</span>
          <span className="muted small" style={{ fontStyle: "italic" }}>{o.sample}</span>
        </button>
      ))}
      <p className="muted small">Dans tous les cas, les cartes ne se moquent jamais du corps, du visage, de l'âge ou de l'origine de quelqu'un. On tape sur ce que les gens font, pas sur ce qu'ils sont.</p>
    </div>
  );
}

/** Écran affiché une seule fois, juste après la création du compte ou la première connexion. */
export function ToneOnboarding({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<Tone>("noir");
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("me/roast", { body: { mode, accept: true } });
      onDone();
    } catch (e: any) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <main className="stack" style={{ maxWidth: 520, margin: "0 auto", padding: "32px 16px 48px" }}>
      <h1>Avant d'entrer : ce jeu est méchant.</h1>
      <p>Les cartes sont écrites par une IA qui fait de l'humour noir et se moque des gens. Celles de tes potes, et les tiennes. Si tu n'aimes pas te faire chambrer, ce n'est pas le bon jeu.</p>
      <form className="stack" onSubmit={submit}>
        <label className="panel row" style={{ alignItems: "flex-start", flexWrap: "nowrap", cursor: "pointer" }}>
          <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} style={{ width: 22, height: 22, flex: "none", marginTop: 2 }} />
          <span>J'ai compris : les cartes que je vais voir et collectionner sont très moqueuses et pleines d'humour noir, et ça me va.</span>
        </label>
        <h2 style={{ marginBottom: 0 }}>Et sur tes cartes à toi ?</h2>
        <p className="muted small" style={{ marginTop: -8 }}>Ce réglage vaut pour les cartes où c'est toi sur la photo. Tu peux le changer quand tu veux dans le QG, section Réglages.</p>
        <Options value={mode} onChange={setMode} />
        {err && <div className="error">{err}</div>}
        <button className="btn block" disabled={!accept || busy}>{mode === "sans_pitie" ? "Allez-y, détruisez-moi" : "J'entre"}</button>
      </form>
    </main>
  );
}

/** Réglage modifiable, dans le QG (section Réglages). */
export function ToneSetting({ value, onSaved, notify }: { value: Tone | null; onSaved: () => Promise<void> | void; notify: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const change = async (mode: Tone) => {
    if (busy || mode === value) return;
    setBusy(true);
    try {
      await api("me/roast", { body: { mode } });
      await onSaved();
      notify(mode === "sans_pitie" ? "Mode Sans pitié activé. Tu l'auras voulu." : "Retour à l'humour noir classique.");
    } catch (e: any) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="section-head"><h2>Ton de tes cartes</h2></div>
      <p className="muted small">Pour les prochaines cartes où c'est toi sur la photo. Les cartes déjà créées ne changent pas.</p>
      <Options value={value ?? "noir"} onChange={change} />
    </>
  );
}
