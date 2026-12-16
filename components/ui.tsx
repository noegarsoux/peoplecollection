"use client";
import { useEffect } from "react";
import { type Card, KIND_LABEL, TYPE_INFO, levelFromXp, rarityOf, scaledStats } from "@/lib/game";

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
  const s = scaledStats(card);
  const lvl = levelFromXp(card.xp);
  const hidden = card.photo === "hidden";
  return (
    <button
      type="button"
      className={`tcard${card.holo ? " holo" : ""}${selected ? " selected" : ""}`}
      data-r={card.rarity}
      style={{ ["--type" as any]: TYPE_INFO[card.type]?.color }}
      onClick={onClick}
      aria-label={`${card.nickname}, ${card.title}`}
      tabIndex={onClick ? 0 : -1}
    >
      {selected && <span className="check">✓</span>}
      <div className="inner">
        <div className="head">
          <span className="name">{card.nickname}</span>
          <span className="pv">{s.pv * 3} PV</span>
        </div>
        <div
          className={`photo${hidden ? " hidden" : ""}`}
          style={card.photo && !hidden ? { backgroundImage: `url("${card.photo}")` } : undefined}
        >
          <span className="badge">{card.type}</span>
          <span className="lvl">Niv. {lvl}</span>
        </div>
        <div className="foot">
          <span className="title">{card.title}</span>
          <span className="mini-stats">
            <span>ATQ {s.atk}</span>
            <span>DEF {s.def}</span>
            <span>VIT {s.vit}</span>
          </span>
          <span className="rarity">
            <span>
              {rarityOf(card.rarity).label}
              {card.holo ? " · Holo" : ""}
            </span>
            <span>#{String(card.serial).padStart(3, "0")}</span>
          </span>
        </div>
      </div>
      {size === "big" && null}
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
