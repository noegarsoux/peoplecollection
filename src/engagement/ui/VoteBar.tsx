"use client";
import { useEffect, useState } from "react";
import { api } from "@/components/ui";
import s from "./hunt.module.css";

type Votes = { cardId: string; counts: Record<string, number>; score: number; mine: string | null; vetoed: boolean; locked?: string | null };

/**
 * Réactions de drôlerie sous une carte (😂 💀 🔥 👑). Une réaction par personne et par carte.
 * La personne photographiée (ou l'auteur·rice) peut retirer la carte des classements.
 */
export default function VoteBar({ gid, cardId, meId, creatorId, subjectUserId, reported }: { gid: string; cardId: string; meId: string; creatorId: string; subjectUserId?: string | null; reported?: boolean }) {
  const [v, setV] = useState<Votes | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setV(null);
    api<Votes>(`engagement/votes?g=${gid}&card=${cardId}`).then(setV, () => {});
  }, [gid, cardId]);
  if (!v) return null;
  // Carte hors classements (inconnu·e sans accord) : on le dit, sans proposer des réactions qui seraient refusées.
  if (v.locked) return <span className="small muted">{v.locked}</span>;
  const own = creatorId === meId;
  const canVeto = [creatorId, subjectUserId].includes(meId);
  const send = async (emoji: string | null) => {
    setErr("");
    try {
      setV(await api<Votes>("engagement/vote", { body: { groupId: gid, cardId, emoji } }));
    } catch (e: any) {
      setErr(e.message);
    }
  };
  const veto = async (on: boolean) => {
    try {
      setV(await api<Votes>("engagement/veto", { body: { groupId: gid, cardId, on } }));
    } catch (e: any) {
      setErr(e.message);
    }
  };
  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className={s.votes}>
        {Object.entries(v.counts).map(([e, n]) => (
          <button key={e} className={s.vote} aria-pressed={v.mine === e} disabled={own || v.vetoed || reported} onClick={() => send(v.mine === e ? null : e)} aria-label={`Réagir ${e}`}>
            {e} <small>{n}</small>
          </button>
        ))}
        <span className="small muted">{v.score} {v.score > 1 ? "pts" : "pt"} de drôlerie</span>
      </div>
      {own && !v.vetoed && <span className="small muted">C'est ta photo : tu ne peux pas voter pour toi. Même les dictateurs font semblant.</span>}
      {v.vetoed && <span className="small muted">Retirée des classements par la personne concernée.</span>}
      {canVeto && (
        <button className="btn ghost small" onClick={() => veto(!v.vetoed)}>
          {v.vetoed ? "Remettre dans les classements" : subjectUserId === meId ? "Je ne veux pas de cette carte dans les classements" : "Retirer des classements"}
        </button>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  );
}
