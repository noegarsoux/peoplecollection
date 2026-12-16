"use client";
/**
 * Jetable parle, le joueur touche pour avancer. Le texte s'écrit lettre à lettre avec sa voix ;
 * toucher pendant qu'il écrit affiche la phrase entière, toucher encore passe à la suivante.
 */
import { useCallback, useEffect, useState } from "react";
import { audio } from "../audio/engine.ts";
import { haptic } from "../haptics.ts";
import type { Mood } from "../jetable/Jetable";
import { SUITE, type Line } from "../jetable/lines.ts";
import { useTypewriter } from "../jetable/useTypewriter.ts";
import { reducedMotion } from "../settings.ts";

export interface DialogueProps {
  lines: Line[];
  onMood?: (mood: Mood) => void;
  onSyllable?: () => void;
  /** Appelé après la dernière réplique. Absent : la dernière reste affichée. */
  onDone?: () => void;
  /** Appelé quand la dernière réplique a fini de s'écrire. */
  onSettled?: () => void;
  /** Toucher n'importe où fait avancer. Sinon le texte s'écrit et attend. */
  tap?: boolean;
  compact?: boolean;
}

export function Dialogue({ lines, onMood, onSyllable, onDone, onSettled, tap = true, compact }: DialogueProps) {
  const [i, setI] = useState(0);
  const line = lines[Math.min(i, lines.length - 1)];
  const last = i >= lines.length - 1;
  const { shown, rest, done, skip } = useTypewriter(line.text, {
    instant: reducedMotion(),
    onSyllable,
    onDone: () => {
      if (last) onSettled?.();
    },
  });

  useEffect(() => {
    if (line.mood) onMood?.(line.mood);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line]);

  // Nouvelles répliques (le parent a changé de sujet) : on repart du début.
  useEffect(() => setI(0), [lines]);

  const advance = useCallback(() => {
    if (!done) return skip();
    if (!last) {
      audio.play("tap.soft");
      haptic("soft");
      return setI((n) => n + 1);
    }
    if (onDone) {
      audio.play("tap.soft");
      haptic("soft");
      onDone();
    }
  }, [done, last, onDone, skip]);

  useEffect(() => {
    if (!tap) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName)) return;
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        advance();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [advance, tap]);

  const waiting = tap && done && (!last || !!onDone);
  return (
    <div className={`pl-dialogue${compact ? " pl-dialogue-compact" : ""}`}>
      <p className="feel-sr" aria-live="polite">
        {line.text}
      </p>
      <p className="pl-voice" aria-hidden="true">
        {shown}
        <span className="pl-voice-rest">{rest}</span>
      </p>
      {tap && (
        <>
          <button type="button" className="pl-tapzone" data-sound="none" onClick={advance} aria-label={SUITE} />
          <span className={`pl-next${waiting ? " is-on" : ""}`} aria-hidden="true">
            {SUITE}
          </span>
        </>
      )}
    </div>
  );
}
