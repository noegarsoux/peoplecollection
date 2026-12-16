"use client";
/**
 * Un bouton qu'il faut maintenir. Sert à « jurer » le code du photographe :
 * on ne valide pas une règle en tapotant, on y laisse le doigt.
 *
 * Pendant l'appui, le condensateur du flash se charge (son qui monte, anneau qui se remplit).
 * Au bout : coup de tampon. Si on lâche avant, tout retombe.
 * Au clavier : maintenir Espace ou Entrée. Avec un lecteur d'écran, une simple activation suffit.
 */
import { useCallback, useEffect, useRef } from "react";
import { audio, type ChargeHandle } from "../audio/engine.ts";
import { haptic, stopHaptics, vibrate } from "../haptics.ts";
import { reducedMotion } from "../settings.ts";
import "./ui.css";

export function HoldButton({ label, ms = 1150, onDone, disabled }: { label: string; ms?: number; onDone: () => void; disabled?: boolean }) {
  const el = useRef<HTMLButtonElement>(null);
  const run = useRef<{ raf: number; start: number; charge: ChargeHandle | null; tick: number; active: boolean }>({ raf: 0, start: 0, charge: null, tick: 0, active: false });
  const done = useRef(onDone);
  done.current = onDone;

  const setP = (p: number) => el.current?.style.setProperty("--p", p.toFixed(3));

  const stop = useCallback((completed: boolean) => {
    const r = run.current;
    if (!r.active) return;
    r.active = false;
    cancelAnimationFrame(r.raf);
    r.charge?.stop();
    r.charge = null;
    el.current?.classList.remove("is-holding");
    if (completed) {
      setP(1);
      el.current?.classList.add("is-done");
      audio.play("stamp");
      haptic("stamp");
      done.current();
    } else {
      setP(0);
      stopHaptics();
      audio.play("tick");
    }
  }, []);

  const start = useCallback(() => {
    const r = run.current;
    if (r.active || disabled) return;
    r.active = true;
    r.start = performance.now();
    r.tick = 0;
    audio.unlock();
    r.charge = audio.charge();
    el.current?.classList.add("is-holding");
    const loop = (now: number) => {
      if (!r.active) return;
      const p = Math.min(1, (now - r.start) / ms);
      setP(p);
      r.charge?.set(p);
      // Un petit cran sous le doigt à chaque quart.
      const quarter = Math.floor(p * 4);
      if (quarter > r.tick && quarter < 4) {
        r.tick = quarter;
        vibrate(8 + quarter * 3);
      }
      if (p >= 1) return stop(true);
      r.raf = requestAnimationFrame(loop);
    };
    r.raf = requestAnimationFrame(loop);
  }, [disabled, ms, stop]);

  useEffect(() => () => stop(false), [stop]);

  return (
    <button
      ref={el}
      type="button"
      className="feel-hold"
      data-sound="none"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch {
          /* Vieux navigateurs : pas grave. */
        }
        start();
      }}
      onPointerUp={() => stop(false)}
      onPointerCancel={() => stop(false)}
      onLostPointerCapture={() => stop(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") stop(false);
      }}
      onBlur={() => stop(false)}
      onClick={(e) => {
        // Activation sans pointeur (lecteur d'écran, commande vocale) ou animations réduites : un geste suffit.
        if (e.detail === 0 || reducedMotion()) {
          run.current.active = true;
          stop(true);
        }
      }}
    >
      <span className="feel-hold-ring" aria-hidden="true" />
      <span className="feel-hold-core" aria-hidden="true">
        <svg viewBox="0 0 48 48" width="34" height="34">
          <path d="M24 3 Q 26 22 45 24 Q 26 26 24 45 Q 22 26 3 24 Q 22 22 24 3 Z" fill="currentColor" />
        </svg>
      </span>
      <span className="feel-hold-label">{label}</span>
    </button>
  );
}
