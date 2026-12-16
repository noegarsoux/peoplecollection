"use client";
/**
 * Fait vibrer l'iPhone quand on touche un de nos boutons.
 *
 * Safari n'a pas d'API de vibration. Mais son interrupteur natif (`<input type="checkbox" switch>`)
 * fait un « tic » quand un doigt le bascule. On en pose donc un, invisible, par-dessus le bouton :
 * le doigt touche l'interrupteur (tic), et on transmet le clic au vrai bouton juste derrière.
 *
 * Ailleurs que sur iPhone, ce composant n'ajoute rien : il rend son enfant dans un simple conteneur.
 * Clavier et lecteurs d'écran ne voient que le vrai bouton.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { canSwitchHaptic } from "../haptics.ts";
import { prefs } from "../settings.ts";
import "./ui.css";

export function HapticZone({ children, block, className }: { children: ReactNode; block?: boolean; className?: string }) {
  const wrap = useRef<HTMLSpanElement>(null);
  const [ios, setIos] = useState(false);
  useEffect(() => {
    const read = () => setIos(canSwitchHaptic() && prefs.get().haptics);
    read();
    return prefs.subscribe(read);
  }, []);
  const find = () => {
    const target = wrap.current?.querySelector<HTMLElement>("button, a, [role='button']");
    return target && !(target as HTMLButtonElement).disabled ? target : null;
  };
  return (
    <span ref={wrap} className={`feel-hap${block ? " feel-hap-block" : ""}${className ? ` ${className}` : ""}`}>
      {children}
      {ios && (
        <input
          type="checkbox"
          className="feel-hap-switch"
          aria-hidden="true"
          tabIndex={-1}
          {...{ switch: "" }}
          onChange={() => {}}
          onPointerDown={(e) => {
            // Les boutons qui réagissent dès que le doigt se pose (le déclencheur) n'attendent pas le clic.
            const target = find();
            if (target) target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerId: e.pointerId, pointerType: e.pointerType }));
          }}
          onClick={(e) => {
            e.stopPropagation();
            find()?.click();
          }}
        />
      )}
    </span>
  );
}
