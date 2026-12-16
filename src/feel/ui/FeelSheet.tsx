"use client";
/**
 * La fenêtre du module (réglages, installation). Elle porte le rôle `sheet` :
 * les sons d'ouverture et de fermeture et l'animation d'entrée viennent tout seuls (voir signals/hooks.ts).
 */
import { useEffect, useRef, type ReactNode } from "react";
import { REGLAGES } from "../jetable/lines.ts";
import "./chrome.css";

export function FeelSheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  return (
    <div className="feel-sheet-bg" data-feel-role="sheet" onClick={onClose}>
      <div className="feel-sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={panel} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="feel-sheet-close" data-feel-role="sheet-close" onClick={onClose} aria-label={REGLAGES.close}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}
