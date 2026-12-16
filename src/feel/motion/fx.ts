/**
 * Les effets visuels ponctuels : flash, éclats, chiffres qui s'envolent, secousses.
 *
 * Tout passe par une couche à part (`.feel-fx`), posée au-dessus de l'application et
 * insensible aux clics. Aucun composant React n'est modifié : on dessine par-dessus.
 * Avec « animations réduites », les éclats et les secousses disparaissent ; le flash devient un voile doux.
 */
import { reducedMotion } from "../settings.ts";

const PALETTE = ["#ff3b2f", "#ffd400", "#fff1ea", "#ff8a00"];

/** Couleur d'accent par rang de rareté (commune → mythique), reprise des cadres de cartes. */
export const RANK_COLORS = ["#b9aaa6", "#7fc8a9", "#4f8cff", "#b46bff", "#ffd400", "#ff2f8a"];

let layer: HTMLDivElement | null = null;

function root(): HTMLDivElement | null {
  if (typeof document === "undefined") return null;
  if (layer && layer.isConnected) return layer;
  layer = document.createElement("div");
  layer.className = "feel-fx";
  layer.setAttribute("aria-hidden", "true");
  document.body.appendChild(layer);
  return layer;
}

function once(el: HTMLElement, ms: number): void {
  const kill = () => el.remove();
  el.addEventListener("animationend", kill, { once: true });
  // Filet de sécurité : si l'animation ne se lance pas (onglet caché), on nettoie quand même.
  window.setTimeout(kill, ms);
}

/** Le flash de l'appareil : l'écran blanchit puis retombe. `strength` de 0 à 1. */
export function flash(strength = 1): void {
  const host = root();
  if (!host) return;
  const el = document.createElement("div");
  el.className = "feel-flash";
  const k = Math.max(0, Math.min(1, strength));
  el.style.setProperty("--k", String(reducedMotion() ? k * 0.35 : k));
  host.appendChild(el);
  once(el, 900);
}

export type FloatTone = "gain" | "loss" | "info";

/** Un petit texte qui s'envole depuis un élément : « +50 », « −1 pose ». */
export function floatText(anchor: Element | { x: number; y: number }, text: string, tone: FloatTone = "gain"): void {
  const host = root();
  if (!host) return;
  let x: number;
  let y: number;
  if (anchor instanceof Element) {
    const r = anchor.getBoundingClientRect();
    if (!r.width && !r.height) return;
    x = r.left + r.width / 2;
    y = r.bottom;
  } else ({ x, y } = anchor);
  const el = document.createElement("span");
  el.className = `feel-float feel-float-${tone}`;
  el.textContent = text;
  el.style.left = `${Math.round(Math.max(28, Math.min(window.innerWidth - 28, x)))}px`;
  el.style.top = `${Math.round(y)}px`;
  host.appendChild(el);
  once(el, 1500);
}

function retrigger(el: Element, cls: string, ms: number): void {
  el.classList.remove(cls);
  // Lire une mesure force le navigateur à oublier l'animation précédente.
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
}

/** Petit rebond : un compteur vient de changer. */
export function bump(el: Element): void {
  if (reducedMotion()) return;
  retrigger(el, "feel-bump", 520);
}

/** Secousse : non. */
export function shake(el: Element): void {
  if (reducedMotion()) return;
  retrigger(el, "feel-shake", 480);
}

// --- Éclats ----------------------------------------------------------------

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Rotation et vitesse de rotation. */
  a: number;
  va: number;
  size: number;
  life: number;
  max: number;
  color: string;
  /** 0 : éclat à quatre branches, 1 : confetti, 2 : point. */
  shape: 0 | 1 | 2;
}

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let sparks: Spark[] = [];
let raf = 0;
let lastT = 0;
let dpr = 1;

function fit(): void {
  if (!canvas) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
}

function ensureCanvas(): CanvasRenderingContext2D | null {
  const host = root();
  if (!host) return null;
  if (canvas && canvas.isConnected && ctx) return ctx;
  canvas = document.createElement("canvas");
  canvas.className = "feel-sparks";
  host.appendChild(canvas);
  ctx = canvas.getContext("2d");
  fit();
  window.addEventListener("resize", fit, { passive: true });
  return ctx;
}

/** L'éclat du flash : une étoile à quatre branches, le motif du jeu. */
function star(c: CanvasRenderingContext2D, r: number): void {
  const w = r * 0.22;
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(w, -w, r, 0);
  c.quadraticCurveTo(w, w, 0, r);
  c.quadraticCurveTo(-w, w, -r, 0);
  c.quadraticCurveTo(-w, -w, 0, -r);
  c.closePath();
  c.fill();
}

function frame(t: number): void {
  if (!ctx || !canvas) return;
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  const alive: Spark[] = [];
  for (const s of sparks) {
    s.life += dt;
    if (s.life >= s.max) continue;
    // Frottement de l'air, puis gravité : ça part vite et ça retombe lentement.
    const drag = Math.pow(0.12, dt);
    s.vx *= drag;
    s.vy = s.vy * drag + 620 * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.a += s.va * dt;
    const k = 1 - s.life / s.max;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.a);
    ctx.globalAlpha = Math.min(1, k * 2.2);
    ctx.fillStyle = s.color;
    if (s.shape === 0) star(ctx, s.size * (0.5 + k * 0.5));
    else if (s.shape === 1) ctx.fillRect(-s.size / 2, -s.size / 4, s.size, s.size / 2);
    else {
      ctx.beginPath();
      ctx.arc(0, 0, s.size * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    alive.push(s);
  }
  sparks = alive;
  if (sparks.length) raf = requestAnimationFrame(frame);
  else {
    raf = 0;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
}

export interface BurstOpts {
  /** Rang de rareté (0 à 5) : plus c'est rare, plus il y a d'éclats. */
  rank?: number;
  count?: number;
  /** Couleur dominante. */
  color?: string;
  /** Force du souffle. */
  power?: number;
  /** Vers le haut plutôt que dans tous les sens. */
  up?: boolean;
}

/** Une gerbe d'éclats depuis un point de l'écran. */
export function burst(x: number, y: number, opts: BurstOpts = {}): void {
  if (reducedMotion() || typeof window === "undefined") return;
  const c = ensureCanvas();
  if (!c) return;
  const rank = Math.max(0, Math.min(5, opts.rank ?? 1));
  const count = Math.min(140, opts.count ?? 10 + rank * 16);
  const power = opts.power ?? 1;
  const accent = opts.color ?? RANK_COLORS[rank];
  for (let i = 0; i < count; i++) {
    const angle = opts.up ? -Math.PI / 2 + (Math.random() - 0.5) * 1.9 : Math.random() * Math.PI * 2;
    const speed = (220 + Math.random() * 520) * power * (0.7 + rank * 0.08);
    const pick = Math.random();
    sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 120,
      a: Math.random() * Math.PI,
      va: (Math.random() - 0.5) * 12,
      size: 6 + Math.random() * 12 + rank,
      life: 0,
      max: 0.7 + Math.random() * 0.7 + rank * 0.08,
      color: pick < 0.45 ? accent : PALETTE[Math.floor(Math.random() * PALETTE.length)],
      shape: pick < 0.4 ? 0 : pick < 0.82 ? 1 : 2,
    });
  }
  // Garde-fou : jamais plus de 400 particules à l'écran.
  if (sparks.length > 400) sparks = sparks.slice(-400);
  if (!raf) {
    lastT = performance.now();
    raf = requestAnimationFrame(frame);
  }
}

/** Gerbe centrée sur un élément. */
export function burstFrom(el: Element, opts: BurstOpts = {}): void {
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return;
  burst(r.left + r.width / 2, r.top + r.height / 2, opts);
}

/** Nombre de particules vivantes (tests). */
export function sparkCount(): number {
  return sparks.length;
}
