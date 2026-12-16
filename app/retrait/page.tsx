"use client";
import { useState } from "react";

// Page publique : toute personne photographiée peut demander le retrait de sa carte, sans compte.
export default function Retrait() {
  const [description, setDescription] = useState("");
  const [where, setWhere] = useState("");
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy");
    setErr("");
    const res = await fetch("/api/removals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ description, where, contact }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setErr(data.error || "Erreur, réessaie.");
      setState("idle");
    } else setState("done");
  };
  return (
    <main className="stack" style={{ maxWidth: 560, paddingBottom: 40 }}>
      <h1>Retirer ma photo</h1>
      <p>People Collection est un jeu privé entre amis, où des joueurs prennent des passants en photo pour en faire des cartes. Les photos ne sont jamais publiques. Si tu penses y figurer et que tu veux que ta carte soit supprimée, dis-le ici : la carte et la photo seront effacées.</p>
      {state === "done" ? (
        <div className="ok">Demande envoyée. Les administrateurs du jeu vont retrouver et supprimer la carte.</div>
      ) : (
        <form className="panel stack" onSubmit={submit}>
          <label>Comment te reconnaître sur la photo ?<textarea rows={4} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Tenue, accessoires, ce que tu faisais…" required minLength={10} maxLength={800} /></label>
          <label>Où et quand ? (optionnel)<input value={where} onChange={(e) => setWhere(e.target.value)} maxLength={200} placeholder="Ex. Place Flagey, samedi vers 15 h" /></label>
          <label>Contact pour te confirmer la suppression (optionnel)<input value={contact} onChange={(e) => setContact(e.target.value)} maxLength={200} placeholder="E-mail ou téléphone" /></label>
          {err && <div className="error">{err}</div>}
          <button className="btn block" disabled={state === "busy"}>Demander le retrait</button>
        </form>
      )}
    </main>
  );
}
