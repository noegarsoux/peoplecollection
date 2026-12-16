"use client";
/**
 * Jetable, le narrateur. Un appareil photo jetable qui sait qu'il est jetable.
 *
 * Tout est en SVG et en CSS : pas d'image, pas de bibliothèque d'animation.
 * L'objectif est son œil (paupières, pupille qui suit le doigt), le flash est son éclat,
 * le compteur de poses est sa jauge d'humeur. Les expressions passent par `data-mood`
 * et quelques variables CSS (voir jetable.css).
 */
import { forwardRef, useEffect, useId, useImperativeHandle, useRef } from "react";
import "./jetable.css";

export type Mood = "blase" | "neutre" | "surpris" | "plisse" | "narquois" | "colere" | "content" | "dort";

export const MOODS: { id: Mood; label: string }[] = [
  { id: "blase", label: "Blasé" },
  { id: "neutre", label: "Neutre" },
  { id: "surpris", label: "Surpris" },
  { id: "plisse", label: "Soupçonneux" },
  { id: "narquois", label: "Narquois" },
  { id: "colere", label: "Agacé" },
  { id: "content", label: "Content (rare)" },
  { id: "dort", label: "Éteint" },
];

export interface JetableHandle {
  /** Le flash part. */
  flash(): void;
  /** Une syllabe : la bouche s'ouvre, le corps tressaute. */
  syllable(): void;
  blink(): void;
  /** Il appuie sur son propre déclencheur et la molette tourne. */
  shoot(): void;
  /** Petit sursaut. */
  hop(): void;
}

export interface JetableProps {
  mood?: Mood;
  /** Largeur en pixels. La hauteur suit. */
  size?: number;
  /** Ce qu'affiche le compteur de poses (2 ou 3 caractères). */
  counter?: string;
  /** L'œil suit le doigt ou la souris. */
  follow?: boolean;
  /** Regard imposé, de -1 à 1 sur chaque axe (prioritaire sur `follow`). */
  look?: { x: number; y: number } | null;
  /** Sans détails fins (étiquette, vis) : pour les petites tailles. */
  simple?: boolean;
  /** Liseré clair autour de la silhouette, façon autocollant : indispensable sur fond sombre ou rouge. */
  sticker?: boolean;
  className?: string;
  /** Description pour les lecteurs d'écran. Vide : décoratif. */
  label?: string;
}

const MAX_LOOK = 9;

function pulse(el: Element | null, cls: string, ms: number): void {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).getBoundingClientRect();
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
}

export const Jetable = forwardRef<JetableHandle, JetableProps>(function Jetable(
  { mood = "blase", size = 200, counter = "27", follow = true, look = null, simple, sticker, className, label = "Jetable, l'appareil photo qui commente" },
  ref,
) {
  const svg = useRef<SVGSVGElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const small = simple ?? size < 96;

  useImperativeHandle(
    ref,
    () => ({
      flash: () => pulse(svg.current, "is-flash", 620),
      syllable: () => pulse(svg.current, "is-syl", 110),
      blink: () => pulse(svg.current, "is-blink", 190),
      shoot: () => pulse(svg.current, "is-shoot", 720),
      hop: () => pulse(svg.current, "is-hop", 420),
    }),
    [],
  );

  // Clignement : à intervalles irréguliers, comme quelqu'un qui s'ennuie.
  useEffect(() => {
    if (mood === "dort") return;
    let t = 0;
    const loop = () => {
      t = window.setTimeout(
        () => {
          if (!document.hidden) pulse(svg.current, "is-blink", 190);
          loop();
        },
        2400 + Math.random() * 4200,
      );
    };
    loop();
    return () => window.clearTimeout(t);
  }, [mood]);

  // Le regard.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const set = (x: number, y: number) => {
      el.style.setProperty("--px", `${(x * MAX_LOOK).toFixed(2)}px`);
      el.style.setProperty("--py", `${(y * MAX_LOOK).toFixed(2)}px`);
    };
    if (look) return set(Math.max(-1, Math.min(1, look.x)), Math.max(-1, Math.min(1, look.y)));
    if (!follow) return set(0, 0);
    let raf = 0;
    let last: PointerEvent | null = null;
    const apply = () => {
      raf = 0;
      if (!last) return;
      const r = el.getBoundingClientRect();
      const dx = last.clientX - (r.left + r.width / 2);
      const dy = last.clientY - (r.top + r.height * 0.5);
      const d = Math.hypot(dx, dy) || 1;
      // Loin : il regarde franchement. Tout près : il louche à peine.
      const k = Math.min(1, d / 220);
      set((dx / d) * k, (dy / d) * k);
    };
    const onMove = (e: PointerEvent) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(apply);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [follow, look]);

  const lens = `jt-lens-${uid}`;
  return (
    <svg
      ref={svg}
      className={`jt${small ? " jt-small" : ""}${sticker ? " jt-sticker" : ""}${className ? ` ${className}` : ""}`}
      data-mood={mood}
      viewBox="0 0 240 236"
      width={size}
      height={Math.round((size * 236) / 240)}
      role={label ? "img" : "presentation"}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <clipPath id={lens}>
          <circle cx="120" cy="116" r="33" />
        </clipPath>
      </defs>

      <ellipse className="jt-shadow" cx="120" cy="226" rx="78" ry="7" />

      {/* Le liseré d'autocollant : les mêmes formes, en clair et en plus épais, glissées dessous. */}
      <g className="jt-halo">
        <path className="jt-strap-move" d="M24 112 C 4 122 0 160 12 186 C 19 200 33 196 30 182 C 26 162 27 140 31 126" />
        <path d="M82 204 v14 h-16" />
        <path d="M158 204 v14 h16" />
      </g>

      <g className="jt-bob jt-halo">
        <rect x="44" y="42" width="44" height="24" rx="8" />
        <circle cx="218" cy="98" r="17" />
        <rect x="146" y="26" width="66" height="46" rx="12" />
        <rect x="20" y="66" width="200" height="140" rx="27" />
        <rect x="20" y="56" width="200" height="140" rx="27" />
      </g>

      {/* La dragonne pend à gauche et se balance. */}
      <path className="jt-strap jt-strap-move" d="M24 112 C 4 122 0 160 12 186 C 19 200 33 196 30 182 C 26 162 27 140 31 126" />

      {/* Les pieds restent au sol pendant que le corps respire. */}
      <path className="jt-foot" d="M82 204 v14 h-16" />
      <path className="jt-foot" d="M158 204 v14 h16" />

      <g className="jt-bob">
        {/* Derrière le boîtier : déclencheur, flash, molette. */}
        <g className="jt-shutter">
          <rect className="jt-ink-fill" x="44" y="42" width="44" height="24" rx="8" />
          <rect className="jt-yellow" x="48" y="45" width="36" height="14" rx="5" />
        </g>
        <g className="jt-wheel">
          <circle className="jt-ink-fill" cx="218" cy="98" r="17" />
          <circle className="jt-teeth" cx="218" cy="98" r="14" />
        </g>
        <g className="jt-flashunit">
          <rect className="jt-ink-fill" x="146" y="26" width="66" height="46" rx="12" />
          <rect className="jt-reflector" x="153" y="33" width="52" height="26" rx="6" />
          {!small && <path className="jt-ribs" d="M162 35 v22 M171 35 v22 M180 35 v22 M189 35 v22 M198 35 v22" />}
        </g>

        {/* Le boîtier : une tranche sombre dessous, comme le bouton Photo du jeu. */}
        <rect className="jt-edge" x="20" y="66" width="200" height="140" rx="27" />
        <rect className="jt-body" x="20" y="56" width="200" height="140" rx="27" />

        {/* La bande de carton. */}
        <path className="jt-band" d="M22.5 160 H217.5 V169 A24.5 24.5 0 0 1 193 193.5 H47 A24.5 24.5 0 0 1 22.5 169 Z" />
        <path className="jt-ink-line" d="M22.5 160 H217.5" />
        {!small && (
          <>
            <text className="jt-micro" x="37" y="181">
              27 POSES
            </text>
            <text className="jt-micro" x="203" y="181" textAnchor="end">
              JETABLE
            </text>
          </>
        )}

        {/* Le viseur. */}
        <rect className="jt-ink-fill" x="36" y="70" width="40" height="27" rx="8" />
        <rect className="jt-glass" x="41" y="75" width="30" height="17" rx="4" />
        <path className="jt-glint-line" d="M46 88 L56 79" />

        {/* Le compteur de poses. */}
        <g className="jt-counter">
          <rect className="jt-ink-fill" x="170" y="78" width="38" height="25" rx="7" />
          <rect className="jt-cream" x="174" y="82" width="30" height="17" rx="4" />
          <text className="jt-count" x="189" y="95.5" textAnchor="middle">
            {counter}
          </text>
        </g>

        {/* L'objectif : son œil. */}
        <circle className="jt-ink-fill" cx="120" cy="116" r="46" />
        <circle className="jt-ring" cx="120" cy="116" r="40.5" />
        <circle className="jt-glass" cx="120" cy="116" r="33" />
        <g clipPath={`url(#${lens})`}>
          <g className="jt-pupil">
            <circle className="jt-iris" cx="120" cy="116" r="19" />
            <circle className="jt-dot" cx="120" cy="116" r="10.5" />
            <circle className="jt-glint" cx="112.5" cy="108" r="4.6" />
            <circle className="jt-glint" cx="127" cy="123" r="1.9" />
          </g>
          <g className="jt-lid jt-lid-top">
            <path className="jt-lid-skin" d="M40 -40 H200 V83 Q120 90 40 83 Z" />
            <path className="jt-lid-edge" d="M40 83 Q120 90 200 83" />
          </g>
          <g className="jt-lid jt-lid-bot">
            <path className="jt-lid-skin" d="M40 272 H200 V149 Q120 131 40 149 Z" />
            <path className="jt-lid-edge" d="M40 149 Q120 131 200 149" />
          </g>
        </g>
        <circle className="jt-rim" cx="120" cy="116" r="33" />

        {/* La bouche : une par humeur, plus la bouche ouverte quand il parle. */}
        <g className="jt-mouths">
          <path className="jt-mouth jt-m-flat" d="M107 177 H133" />
          <path className="jt-mouth jt-m-skew" d="M106 179 Q 120 177 134 174" />
          <path className="jt-mouth jt-m-smirk" d="M106 176 Q 122 184 135 172" />
          <path className="jt-mouth jt-m-frown" d="M106 181 Q 120 171 134 181" />
          <path className="jt-mouth jt-m-smile" d="M105 174 Q 120 186 135 174" />
          <ellipse className="jt-mouth jt-m-o" cx="120" cy="177" rx="6" ry="6.5" />
          <ellipse className="jt-mouth jt-m-talk" cx="120" cy="177" rx="9" ry="6" />
        </g>

        {/* L'éclat du flash, par-dessus tout le reste. */}
        <path className="jt-eclat" d="M179 2 Q 183 42 219 46 Q 183 50 179 90 Q 175 50 139 46 Q 175 42 179 2 Z" />
      </g>
    </svg>
  );
});
