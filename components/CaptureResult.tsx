"use client";
import { useState } from "react";
import { FILM_MAX } from "@/lib/game";
import { CardReveal } from "@/src/cards/CardReveal";
import { toCardView } from "@/src/cards/adapter";
import { notificationText } from "@/src/economy/ui/ProgressionSheet";
import type { Notification } from "@/src/economy/types";
import type { ClientCard } from "./ui";

/** Réponse de POST /api/capture : la carte, puis ce que chaque module en a tiré. */
export type CaptureOutcome = {
  card: ClientCard & { pendingConsent?: boolean };
  pendingConsent?: boolean;
  progression?: { notifications: Notification[]; coins: number } | null;
  engagement?: { notifications: string[]; coins: number } | null;
  collections?: { kind: string; text: string }[] | null;
};

/** Jetons de base d'une capture (voir POST capture dans app/api/[...path]/route.ts). */
const BASE_CAPTURE_COINS = 5;

type Line = { tone: "gain" | "info" | "soft"; text: string };

/** Tout ce que la capture a déclenché, dans l'ordre où on a envie de le lire. */
export function lootLines(o: CaptureOutcome): Line[] {
  const lines: Line[] = [];
  if (o.pendingConsent) lines.push({ tone: "info", text: "Carte en attente : la personne taguée doit la valider avant que le groupe la voie." });
  for (const n of o.progression?.notifications ?? []) {
    const text = notificationText(n);
    if (text) lines.push({ tone: "gain", text });
  }
  for (const text of o.engagement?.notifications ?? []) lines.push({ tone: "gain", text });
  for (const n of o.collections ?? []) lines.push({ tone: n.kind === "doublon" || n.kind === "limite" ? "soft" : "gain", text: n.text });
  return lines;
}

/**
 * L'écran d'après capture : d'abord la révélation de la carte, seule à l'écran,
 * puis le butin (jetons, quêtes, chasse, collections) et la suite.
 */
export function CaptureResult({ outcome, films, onOpen, onAgain, onDone }: { outcome: CaptureOutcome; films: number; onOpen: () => void; onAgain: () => void; onDone: () => void }) {
  const [revealed, setRevealed] = useState(false);
  const coins = BASE_CAPTURE_COINS + (outcome.progression?.coins ?? 0) + (outcome.engagement?.coins ?? 0);
  const lines = lootLines(outcome);
  return (
    <div className="stack loot">
      <CardReveal key={outcome.card.id} card={toCardView(outcome.card)} width={260} backdrop onRevealed={() => setRevealed(true)} />
      {revealed && (
        <>
          {/* Le butin : un reçu de caisse, qu'on détache sous la carte. */}
          <div className="pc-papier pc-ticket loot-panel pc-entree" role="status" data-feel-role="capture-result">
            <div className="loot-tete">
              <div>
                <p className="pc-micro">Reçu de capture · n° {String(outcome.card.serial ?? 0).padStart(4, "0")}</p>
                <h3 className="pc-inter">Butin</h3>
              </div>
              <b className="loot-coins">+{coins} jetons</b>
            </div>
            {lines.length > 0 && (
              <ul className="loot-lines">
                {lines.map((l, i) => (
                  <li key={i} data-tone={l.tone} style={{ animationDelay: `${Math.min(i, 6) * 0.12}s` }}>{l.text}</li>
                ))}
              </ul>
            )}
          </div>
          <div className="pc-pile-serree">
            <button className="btn block" onClick={onOpen}>Voir la fiche de {outcome.card.nickname}</button>
            {films > 0 ? (
              <button className="btn dark block" onClick={onAgain}>Encore une photo ({films}/{FILM_MAX})</button>
            ) : (
              <button className="btn dark block" onClick={onDone}>Retour à la collection</button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
