"use client";
/**
 * Briques partagées du hub social : types côté client, contexte du hub,
 * sélecteur de cartes, confirmation en ligne et petits utilitaires.
 */
import { createContext, useContext, useState } from "react";
import type { Card } from "@/lib/game";
import { TCard, type ClientCard } from "@/components/ui";
import type { BaseTrade } from "@/src/social/types";

export type Me = { user: { id: string; username: string }; groups: { id: string; name: string; code: string; isOwner: boolean }[] };

export type StateMember = {
  userId: string;
  username: string;
  coins: number;
  elo: number;
  films: number;
  captures: number;
  trades: number;
  wins: number;
  losses: number;
};

export type StateCard = ClientCard & { pendingConsent?: boolean };

export type GroupState = {
  me: { id: string; username: string; isAdmin: boolean };
  group: { id: string; name: string; code: string; ownerId: string };
  member: StateMember;
  members: StateMember[];
  cards: StateCard[];
  trades: BaseTrade[];
};

export type HubCtx = {
  gid: string;
  me: Me["user"];
  state: GroupState | null;
  reloadState: () => Promise<void>;
  /** Message bref annoncé aux lecteurs d'écran (zone aria-live du hub). */
  notify: (msg: string) => void;
  /** Traduit une erreur d'API en message ; un 401 bascule le hub en « connecte-toi ». */
  errorText: (e: unknown) => string;
  /** Ouvre la fiche d'une carte, quand le hub vit dans l'app principale (onglet QG). */
  openCard?: (cardId: string) => void;
};

export const HubContext = createContext<HubCtx | null>(null);

export function useHub(): HubCtx {
  const ctx = useContext(HubContext);
  if (!ctx) throw new Error("useHub hors du hub social");
  return ctx;
}

/** Statut HTTP d'une erreur levée par api(). */
export const statusOf = (e: unknown): number | undefined => (e as { status?: number } | null)?.status;
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : "Oups, quelque chose a coincé.");

/**
 * Carte prête pour TCard : on préfère la version de /api/state (photo servie
 * par la base), sinon on reconstruit l'URL de la photo privée.
 */
export function toClientCard(card: Card, gid: string, state?: GroupState | null): StateCard {
  const known = state?.group.id === gid ? state.cards.find((c) => c.id === card.id) : undefined;
  if (known) return known;
  const raw = card as Card & { photo?: string | null };
  return { ...card, photo: raw.photo ? (card.reported ? "hidden" : `/api/photo/${card.id}?g=${gid}`) : null };
}

/** Une carte peut-elle partir en échange ? (pas en attente d'accord, pas signalée) */
export const tradable = (c: StateCard) => !c.pendingConsent && !c.reported && c.photo !== "hidden";

export function plural(n: number, one: string, many: string) {
  return `${n} ${n > 1 ? many : one}`;
}

export function formatDate(ts: number) {
  return new Date(ts).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function SocEmpty({ emoji, title, children }: { emoji: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="soc-empty">
      <span className="soc-empty-emoji" aria-hidden="true">
        {emoji}
      </span>
      <b>{title}</b>
      {children && <p className="muted small">{children}</p>}
    </div>
  );
}

export function SocLoading({ label = "Chargement…" }: { label?: string }) {
  return (
    <div className="soc-loading" role="status">
      <span className="soc-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      <span className="muted small">{label}</span>
    </div>
  );
}

export function SocError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error soc-error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn ghost small" onClick={onRetry}>
          Réessayer
        </button>
      )}
    </div>
  );
}

/** Bouton qui demande une confirmation en ligne (pas de window.confirm). */
export function SocConfirm({
  label,
  confirmLabel,
  question,
  onConfirm,
  className = "btn ghost small",
  danger = true,
  disabled,
}: {
  label: React.ReactNode;
  confirmLabel: string;
  question: string;
  onConfirm: () => void | Promise<void>;
  className?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking)
    return (
      <button type="button" className={className} onClick={() => setAsking(true)} disabled={disabled}>
        {label}
      </button>
    );
  return (
    <div className="soc-confirm" role="group" aria-label={question}>
      <span className="small">{question}</span>
      <div className="row">
        <button
          type="button"
          className={`btn small${danger ? " soc-danger" : ""}`}
          disabled={busy}
          autoFocus
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
              setAsking(false);
            }
          }}
        >
          {busy ? "Un instant…" : confirmLabel}
        </button>
        <button type="button" className="btn ghost small" onClick={() => setAsking(false)} disabled={busy}>
          Annuler
        </button>
      </div>
    </div>
  );
}

/** Grille de cartes sélectionnables (multi ou unique). */
export function SocCardPicker({
  cards,
  selected,
  onChange,
  max = 5,
  single = false,
  empty = "Aucune carte disponible.",
  label,
}: {
  cards: StateCard[];
  selected: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  single?: boolean;
  empty?: string;
  label: string;
}) {
  if (!cards.length) return <p className="muted small">{empty}</p>;
  const toggle = (id: string) => {
    if (single) return onChange(selected[0] === id ? [] : [id]);
    if (selected.includes(id)) return onChange(selected.filter((x) => x !== id));
    if (selected.length >= max) return;
    onChange([...selected, id]);
  };
  return (
    <div className="soc-picker" role="group" aria-label={label}>
      {cards.map((c) => (
        <div className="soc-picker-item" key={c.id}>
          <TCard card={c} selected={selected.includes(c.id)} onClick={() => toggle(c.id)} />
        </div>
      ))}
    </div>
  );
}

/** Mini rangée de cartes (lecture seule) par identifiants. */
export function SocCardStrip({ ids, cards, emptyText = "Aucune carte" }: { ids: string[]; cards: StateCard[]; emptyText?: string }) {
  const list = ids.map((id) => cards.find((c) => c.id === id)).filter(Boolean) as StateCard[];
  if (!ids.length) return <span className="muted small">{emptyText}</span>;
  return (
    <div className="soc-strip">
      {list.map((c) => (
        <div className="soc-strip-item" key={c.id}>
          <TCard card={c} />
        </div>
      ))}
      {list.length < ids.length && <span className="muted small">+ {ids.length - list.length} carte(s) invisible(s)</span>}
    </div>
  );
}
