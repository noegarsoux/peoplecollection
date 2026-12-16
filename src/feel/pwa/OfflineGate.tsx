"use client";
/**
 * Le jeu a démarré sans réseau. L'application, elle, afficherait son écran de connexion,
 * comme si le joueur avait été déconnecté. On pose cet écran par-dessus : il dit la vérité
 * et repart tout seul quand le réseau revient.
 */
import { useEffect } from "react";
import { fontVars } from "../fonts.ts";
import { Jetable } from "../jetable/Jetable";
import { HORS_LIGNE } from "../jetable/lines.ts";
import "../ui/chrome.css";

export default function OfflineGate() {
  useEffect(() => {
    const retry = () => window.location.reload();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);
  return (
    <div className={`feel-gate feel-scope ${fontVars}`} role="alertdialog" aria-modal="true" aria-label={HORS_LIGNE.gate.title}>
      <div className="feel-gate-box">
        <Jetable mood="blase" size={132} sticker follow={false} />
        <h1>{HORS_LIGNE.gate.title}</h1>
        <p className="feel-voice">{HORS_LIGNE.gate.text.text}</p>
        <button type="button" className="feel-cta" data-sound="tap.primary" onClick={() => window.location.reload()}>
          {HORS_LIGNE.gate.retry}
        </button>
        <p className="feel-label">{HORS_LIGNE.gate.note}</p>
      </div>
    </div>
  );
}
