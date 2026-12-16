"use client";
import { useEffect, useMemo } from "react";
import { type Card, KIND_LABEL, TYPE_INFO, scaledStats } from "@/lib/game";
import { PersonCard } from "@/src/cards/PersonCard";
import { toCardView } from "@/src/cards/adapter";
import { Icone } from "@/src/design/icons";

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
      onClick={onClick}
      aria-label={`${card.nickname}, ${card.title}`}
      aria-pressed={selected}
      tabIndex={onClick ? 0 : -1}
      data-feel-role="card"
    >
      {/* Sélectionnée : le viseur accroche la carte (voir .tcard.selected), et une coche le confirme. */}
      {selected && (
        <span className="check">
          <Icone nom="coche" />
        </span>
      )}
      {/* En grand : la carte suit le doigt et le gyroscope. En grille : seulement la souris. */}
      <PersonCard card={view} tilt={size === "big" ? "full" : "hover"} />
    </button>
  );
}

export function StatBars({ card }: { card: ClientCard }) {
  const s = scaledStats(card);
  const rows: [string, string, number, number][] = [
    ["PV", "Points de vie", s.pv * 3, 600],
    ["ATQ", "Attaque", s.atk, 200],
    ["DEF", "Défense", s.def, 200],
    ["VIT", "Vitesse", s.vit, 200],
  ];
  // La couleur du type appartient à la carte : sur sa fiche, les échelles la portent.
  const color = TYPE_INFO[card.type]?.color;
  return (
    <div className="stat-bars" style={color ? ({ "--c": color } as React.CSSProperties) : undefined}>
      {rows.map(([k, name, v, max]) => (
        <div className="bar" key={k}>
          <abbr title={name} style={{ textDecoration: "none" }}>{k}</abbr>
          <span className="track">
            <span className="fill" style={{ width: `${Math.min(100, (v / max) * 100)}%` }} />
          </span>
          <span>{v}</span>
        </div>
      ))}
    </div>
  );
}

export function Abilities({ card }: { card: ClientCard }) {
  return (
    <div>
      {card.abilities.map((a, i) => (
        <div className="ability" key={i}>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap", alignItems: "baseline" }}>
            <b>{a.name}</b>
            <span className="pc-micro" style={{ flex: "none" }}>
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

/**
 * Fenêtre : elle monte du bas comme un rideau. Sa barre reste collée en haut,
 * avec ce qu'on regarde à gauche et la sortie à droite.
 */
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
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} data-feel-role="sheet">
        <div className="sheet-bar">
          <span className="pc-legende" aria-hidden="true">{label}</span>
          <button type="button" className="sheet-close" onClick={onClose}>
            Fermer
            <Icone nom="fermer" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/**
 * Anciens noms des icônes, gardés pour le code existant. Les dessins sont ceux de
 * src/design/icons.tsx : pour un nouveau besoin, utiliser <Icone nom="…" /> directement.
 */
export const Icon = {
  camera: <Icone nom="appareil" />,
  cards: <Icone nom="cartes" />,
  fight: <Icone nom="duel" />,
  trade: <Icone nom="echanger" />,
  group: <Icone nom="bande" />,
  quest: <Icone nom="mire" />,
  coin: <Icone nom="jeton" />,
  film: <Icone nom="pellicule" />,
  flame: <Icone nom="flamme" />,
  chevron: <Icone nom="chevron" />,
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
