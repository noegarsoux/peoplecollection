"use client";
import { useEffect, useMemo } from "react";
import { type Card, KIND_LABEL, scaledStats } from "@/lib/game";
import { PersonCard } from "@/src/cards/PersonCard";
import { toCardView } from "@/src/cards/adapter";

export type ClientCard = Card & { photo: string | null };

export async function api<T = any>(path: string, opts: { method?: string; body?: any; form?: FormData } = {}): Promise<T> {
  const res = await fetch(`/api/${path}`, {
    method: opts.method ?? (opts.body || opts.form ? "POST" : "GET"),
    headers: opts.body ? { "content-type": "application/json" } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Erreur ${res.status}`) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data as T;
}

export function TCard({ card, onClick, selected, size }: { card: ClientCard; onClick?: () => void; selected?: boolean; size?: "big" }) {
  const view = useMemo(() => toCardView(card), [card]);
  return (
    <button
      type="button"
      className={`tcard${selected ? " selected" : ""}`}
      data-card={card.id}
      onClick={onClick}
      aria-label={`${card.nickname}, ${card.title}`}
      aria-pressed={selected}
      tabIndex={onClick ? 0 : -1}
    >
      {selected && <span className="check">✓</span>}
      {/* En grand : la carte suit le doigt et le gyroscope. En grille : seulement la souris. */}
      <PersonCard card={view} tilt={size === "big" ? "full" : "hover"} />
    </button>
  );
}

export function StatBars({ card }: { card: ClientCard }) {
  const s = scaledStats(card);
  const rows: [string, number, number][] = [
    ["PV", s.pv * 3, 600],
    ["ATQ", s.atk, 200],
    ["DEF", s.def, 200],
    ["VIT", s.vit, 200],
  ];
  return (
    <div className="stat-bars">
      {rows.map(([k, v, max]) => (
        <div className="bar" key={k}>
          <span>{k}</span>
          <span className="track">
            <span className="fill" style={{ width: `${Math.min(100, (v / max) * 100)}%`, display: "block" }} />
          </span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

export function Abilities({ card }: { card: ClientCard }) {
  return (
    <div className="stack" style={{ gap: 10 }}>
      {card.abilities.map((a, i) => (
        <div className="ability" key={i}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <b>{a.name}</b>
            <span className="tag">
              {KIND_LABEL[a.kind]}
              {a.cost ? ` · tous les ${a.cost} tours` : " · de base"}
            </span>
          </div>
          {a.description && <p className="muted small">{a.description}</p>}
        </div>
      ))}
    </div>
  );
}

export function Sheet({ onClose, children, label }: { onClose: () => void; children: React.ReactNode; label: string }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <button className="btn ghost small sheet-close" onClick={onClose}>
          Fermer
        </button>
        {children}
      </div>
    </div>
  );
}

export const Icon = {
  camera: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  ),
  cards: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
      <rect x="3" y="6" width="11" height="15" rx="2" />
      <path d="M8 3h11a2 2 0 0 1 2 2v13" />
    </svg>
  ),
  fight: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="M4 4l10 10M14 4L4 14M17 17l3 3M15 19l4-4M3 20l3-3" />
    </svg>
  ),
  trade: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 8h14l-4-4M20 16H6l4 4" />
    </svg>
  ),
  group: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c1-4 3.5-6 6.5-6s5.5 2 6.5 6" />
      <circle cx="17" cy="7" r="2.5" />
      <path d="M17 12.5c2.5 0 4 1.8 4.5 4.5" />
    </svg>
  ),
  quest: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </svg>
  ),
  coin: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v9M9.5 9.5h4a1.75 1.75 0 0 1 0 3.5h-3a1.75 1.75 0 0 0 0 3.5h4" strokeWidth="1.9" />
    </svg>
  ),
  film: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 3.5v17M16 3.5v17M4 9h4M4 15h4M16 9h4M16 15h4" strokeWidth="1.9" />
    </svg>
  ),
  flame: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-2.6 1.5-4.3 3-5.8.3 1.6 1 2.5 2 3C10.2 8.5 11 5.5 14 3c0 3 4.5 5.5 4.5 11.2C18.5 18.2 15.9 21 12 21z" />
    </svg>
  ),
  chevron: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 5l7 7-7 7" />
    </svg>
  ),
};

export function timeAgo(ts: number) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

// Réduit la photo avant envoi : plus rapide, moins cher pour l'IA, et rien d'inutile n'est stocké.
export async function shrinkImage(file: File, max = 1024): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}
