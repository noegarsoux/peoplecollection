"use client";
import { useEffect, useRef } from "react";

/**
 * Inclinaison d'une carte au pointeur, au doigt et au gyroscope.
 *
 * Le hook n'entraîne aucun rendu React : il écrit des variables CSS sur l'élément,
 * et toute la matière (reflets, foil, parallaxe) en découle dans la feuille de style.
 *
 *   --mx, --my   position de la lumière, de 0 à 1
 *   --rx, --ry   rotation de la carte
 *   --hyp        distance au centre, de 0 à 1
 *   --on         intensité des effets, de 0 à 1
 */
export type TiltMode = "none" | "hover" | "full";

export interface TiltOptions {
  /** none : figée. hover : souris seulement (grilles). full : souris, doigt, gyroscope. */
  mode?: TiltMode;
  /** Angle maximal en degrés. */
  max?: number;
  /** Suivre le gyroscope quand il est autorisé (mode full). */
  gyro?: boolean;
  /** Mouvement lent quand personne ne touche la carte. */
  idle?: boolean;
  /** Intensité des effets au repos, de 0 à 1. */
  rest?: number;
}

// --- Gyroscope partagé -------------------------------------------------------

type GyroListener = (x: number, y: number) => void;
const gyroListeners = new Set<GyroListener>();
let gyroState: "unknown" | "granted" | "denied" = "unknown";
let gyroBound = false;
let baseBeta: number | null = null;
let baseGamma: number | null = null;

function onOrientation(e: DeviceOrientationEvent) {
  if (e.beta == null || e.gamma == null) return;
  if (baseBeta == null || baseGamma == null) {
    baseBeta = e.beta;
    baseGamma = e.gamma;
  }
  // La position de repos suit lentement la main : pas besoin de tenir le téléphone à plat.
  baseBeta += (e.beta - baseBeta) * 0.012;
  baseGamma += (e.gamma - baseGamma) * 0.012;
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const x = clamp((e.gamma - baseGamma) / 22);
  const y = clamp((e.beta - baseBeta) / 22);
  gyroListeners.forEach((fn) => fn(x, y));
}

function bindGyro() {
  if (gyroBound || typeof window === "undefined") return;
  gyroBound = true;
  window.addEventListener("deviceorientation", onOrientation, { passive: true });
}

/**
 * Demande l'accès au gyroscope. Sur iOS, à appeler depuis un geste (tap).
 * Sans effet sur ordinateur. Renvoie true si les cartes peuvent suivre le téléphone.
 */
export async function enableGyro(): Promise<boolean> {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") return false;
  if (gyroState === "granted") return true;
  const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  try {
    if (typeof D.requestPermission === "function") {
      const res = await D.requestPermission();
      gyroState = res === "granted" ? "granted" : "denied";
    } else {
      gyroState = "granted";
    }
  } catch {
    gyroState = "denied";
  }
  if (gyroState === "granted") bindGyro();
  return gyroState === "granted";
}

/** Android et ordinateurs n'exigent pas de geste : on écoute tout de suite. */
function autoEnableGyro() {
  if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") return;
  const D = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
  if (typeof D.requestPermission !== "function" && gyroState === "unknown") {
    gyroState = "granted";
    bindGyro();
  }
}

// --- Hook --------------------------------------------------------------------

export function useTilt<T extends HTMLElement>(options: TiltOptions = {}) {
  const { mode = "hover", max = 16, gyro = true, idle = false, rest = 0 } = options;
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const set = (x: number, y: number, on: number) => {
      const dx = x - 0.5;
      const dy = y - 0.5;
      el.style.setProperty("--mx", x.toFixed(4));
      el.style.setProperty("--my", y.toFixed(4));
      el.style.setProperty("--rx", `${(-dy * 2 * max).toFixed(3)}deg`);
      el.style.setProperty("--ry", `${(dx * 2 * max).toFixed(3)}deg`);
      el.style.setProperty("--hyp", Math.min(1, Math.hypot(dx, dy) * 2).toFixed(4));
      el.style.setProperty("--on", on.toFixed(4));
    };

    if (mode === "none" || reduce) {
      // Une lumière fixe, légèrement décentrée, suffit à faire lire la matière.
      set(0.32, 0.26, Math.max(rest, 0.35));
      el.style.setProperty("--rx", "0deg");
      el.style.setProperty("--ry", "0deg");
      return;
    }

    const cur = { x: 0.5, y: 0.5, on: rest };
    const vel = { x: 0, y: 0, on: 0 };
    const target = { x: 0.5, y: 0.5, on: rest };
    let pointer = false;
    let gyroActive = false;
    let gyroAt = 0;
    let raf = 0;
    let visible = true;
    let running = false;

    const frame = (t: number) => {
      raf = 0;
      if (!pointer) {
        if (gyroActive && t - gyroAt < 1500) {
          // la cible est déjà posée par le gyroscope
        } else if (idle) {
          const s = t / 1000;
          target.x = 0.5 + 0.3 * Math.cos(s * 0.9);
          target.y = 0.5 + 0.24 * Math.sin(s * 1.35);
          target.on = Math.max(rest, 0.7);
        } else {
          target.x = 0.5;
          target.y = 0.5;
          target.on = rest;
        }
      }
      // Ressort amorti : la carte a du poids, elle dépasse un peu puis se pose.
      const k = pointer ? 0.14 : 0.06;
      const damp = pointer ? 0.72 : 0.82;
      (["x", "y", "on"] as const).forEach((a) => {
        vel[a] = (vel[a] + (target[a] - cur[a]) * k) * damp;
        cur[a] += vel[a];
      });
      set(cur.x, cur.y, Math.max(0, Math.min(1, cur.on)));
      const moving =
        Math.abs(vel.x) + Math.abs(vel.y) + Math.abs(vel.on) > 0.0004 ||
        Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.0004;
      running = visible && (moving || idle || pointer || (gyroActive && t - gyroAt < 1500));
      if (running) raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && visible) raf = requestAnimationFrame(frame);
    };

    const fromEvent = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      target.x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      target.y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
      target.on = 1;
    };
    const canUse = (e: PointerEvent) => mode === "full" || e.pointerType === "mouse";
    const onMove = (e: PointerEvent) => {
      if (!canUse(e)) return;
      pointer = true;
      fromEvent(e);
      kick();
    };
    const onDown = (e: PointerEvent) => {
      if (mode === "full" && gyro) void enableGyro();
      onMove(e);
    };
    const onLeave = () => {
      pointer = false;
      kick();
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerup", (e) => e.pointerType !== "mouse" && onLeave());
    el.addEventListener("pointercancel", onLeave);

    let offGyro: (() => void) | undefined;
    if (mode === "full" && gyro) {
      autoEnableGyro();
      const listener: GyroListener = (x, y) => {
        if (pointer) return;
        gyroActive = true;
        gyroAt = performance.now();
        target.x = 0.5 + x * 0.5;
        target.y = 0.5 + y * 0.5;
        target.on = 1;
        kick();
      };
      gyroListeners.add(listener);
      offGyro = () => gyroListeners.delete(listener);
    }

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) kick();
    });
    io.observe(el);

    set(0.5, 0.5, rest);
    kick();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      offGyro?.();
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointercancel", onLeave);
    };
  }, [mode, max, gyro, idle, rest]);

  return ref;
}
