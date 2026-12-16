import type { CSSProperties, ReactNode } from "react";
import { Icone, type NomGlyphe } from "./icons";

/**
 * Les motifs de la direction, en composants. Ils ne portent aucune logique : ils
 * posent les bonnes classes de src/design/components.css et les bons attributs
 * d'accessibilité. On peut tout aussi bien écrire les classes à la main.
 */

type Ton = "accent" | "alerte" | "papier" | "encre" | "nuit" | "neutre";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** Petit pavé d'encre suivi d'une rubrique en capitales. Se place au-dessus d'un titre. */
export function Surtitre({ children, ton, className }: { children: ReactNode; ton?: "alerte" | "neutre"; className?: string }) {
  return (
    <p className={cx("pc-surtitre", className)} data-ton={ton}>
      {children}
    </p>
  );
}

/** Tampon encré de travers : un verdict (ENCAISSÉ, K.O., RATÉ, EXCLU). */
export function Tampon({
  children,
  ton,
  taille,
  angle = -6,
  frappe,
  className,
}: {
  children: ReactNode;
  ton?: "accent" | "papier" | "encre";
  taille?: "petit" | "grand";
  angle?: number;
  /** Joue l'animation de frappe à l'apparition. */
  frappe?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cx("pc-tampon", frappe && "pc-tamponne", className)}
      data-ton={ton}
      data-taille={taille}
      style={{ "--angle": `${angle}deg` } as CSSProperties}
    >
      {children}
    </span>
  );
}

/** Bande pleine largeur, façon dernière minute. `cle` est le mot-clé en négatif à gauche. */
export function Bandeau({
  cle,
  children,
  ton,
  onClick,
  fin,
  className,
}: {
  cle?: ReactNode;
  children: ReactNode;
  ton?: "alerte" | "papier" | "nuit";
  onClick?: () => void;
  /** Contenu calé à droite (un compteur, une flèche). */
  fin?: ReactNode;
  className?: string;
}) {
  const inner = (
    <>
      {cle ? <span className="pc-bandeau-cle">{cle}</span> : null}
      <span className="pc-bandeau-texte">{children}</span>
      {fin ? <span>{fin}</span> : null}
    </>
  );
  if (onClick) {
    return (
      <button type="button" className={cx("pc-bandeau", className)} data-ton={ton} onClick={onClick}>
        {inner}
      </button>
    );
  }
  return (
    <div className={cx("pc-bandeau", className)} data-ton={ton}>
      {inner}
    </div>
  );
}

/** Échelle graduée à bouts carrés. `valeur` va de 0 à 1. */
export function Jauge({
  valeur,
  ton,
  taille,
  label,
  couleur,
  className,
}: {
  valeur: number;
  ton?: "accent" | "alerte";
  taille?: "fine" | "forte";
  /** Ce que mesure la jauge, pour les lecteurs d'écran. */
  label?: string;
  /** Couleur imposée (type d'une carte, par exemple). */
  couleur?: string;
  className?: string;
}) {
  const v = Math.max(0, Math.min(1, Number.isFinite(valeur) ? valeur : 0));
  return (
    <span
      className={cx("pc-jauge", className)}
      data-ton={ton}
      data-taille={taille}
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      style={{ "--v": v, ...(couleur ? { "--c": couleur } : null) } as CSSProperties}
    />
  );
}

/** État vide : une phrase dite à voix basse, une légende, au besoin une action. */
export function Vide({ phrase, legende, children, className }: { phrase: ReactNode; legende?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cx("pc-vide", className)}>
      <p>{phrase}</p>
      {legende ? <p className="pc-legende">{legende}</p> : null}
      {children}
    </div>
  );
}

/** Attente : le viseur cherche le point. */
export function MiseAuPoint({ legende = "Mise au point", className }: { legende?: ReactNode; className?: string }) {
  return (
    <div className={cx("loader", className)} role="status">
      <div className="spin" aria-hidden="true" />
      <p>{legende}</p>
    </div>
  );
}

/** Navigation d'une page : des rubriques soulignées. */
export function Rubriques<T extends string>({
  items,
  valeur,
  onChange,
  label,
  className,
}: {
  items: ReadonlyArray<{ id: T; label: ReactNode; pastille?: number }>;
  valeur: T;
  onChange: (id: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cx("pc-rubriques", className)} role="group" aria-label={label}>
      {items.map((it) => (
        <button key={it.id} type="button" aria-pressed={it.id === valeur} onClick={() => onChange(it.id)}>
          {it.label}
          {it.pastille ? <span className="pc-pastille">{it.pastille}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Ligne de reçu : libellé, points de conduite, montant. */
export function Ligne({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cx("pc-ligne", className)}>
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

/** Carré d'identité : l'initiale d'un joueur, ou sa photo. */
export function Initiale({
  nom,
  taille = 40,
  ton,
  photo,
  className,
}: {
  nom: string;
  taille?: number;
  ton?: "accent" | "papier";
  photo?: string | null;
  className?: string;
}) {
  const lettre = (nom.trim()[0] ?? "?").toUpperCase();
  return (
    <span
      className={cx("pc-initiale", className)}
      data-ton={ton}
      aria-hidden="true"
      style={{ "--taille": `${taille}px`, ...(photo ? { backgroundImage: `url(${photo})` } : null) } as CSSProperties}
    >
      {photo ? null : lettre}
    </span>
  );
}

/** Pastille dentelée des promos de kiosque : un gain, un prix, une prime. */
export function EclatPrix({
  children,
  taille = 84,
  ton,
  angle = -9,
  className,
}: {
  children: ReactNode;
  taille?: number;
  ton?: "alerte" | "papier";
  angle?: number;
  className?: string;
}) {
  return (
    <span className={cx("pc-eclat", className)} data-ton={ton} style={{ "--taille": `${taille}px`, "--angle": `${angle}deg` } as CSSProperties}>
      {children}
    </span>
  );
}

/** Étiquette : un mot en capitales sur un pavé. */
export function Etiquette({
  children,
  ton,
  glyphe,
  className,
}: {
  children: ReactNode;
  ton?: "accent" | "alerte" | "papier" | "trait";
  glyphe?: NomGlyphe;
  className?: string;
}) {
  return (
    <span className={cx("pc-etiquette", className)} data-ton={ton}>
      {glyphe ? <Icone nom={glyphe} /> : null}
      {children}
    </span>
  );
}

/** Un montant avec son glyphe : jetons, éclats, pellicule. */
export function Montant({
  glyphe,
  children,
  titre,
  className,
}: {
  glyphe: NomGlyphe;
  children: ReactNode;
  /** Nom de l'unité, annoncé aux lecteurs d'écran (« jetons »). */
  titre?: string;
  className?: string;
}) {
  return (
    <span className={cx("pc-montant", className)}>
      <Icone nom={glyphe} />
      <span>{children}</span>
      {titre ? <span className="pc-sr"> {titre}</span> : null}
    </span>
  );
}

export type { Ton };
export { Icone };
