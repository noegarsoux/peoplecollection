"use client";
/**
 * Le texte qui s'écrit lettre à lettre, avec la voix de Jetable.
 * Une syllabe sur deux fait un son : assez pour qu'on l'entende marmonner, pas assez pour agacer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audio } from "../audio/engine.ts";
import { isVoiced } from "../audio/voice.ts";

export interface TypeOpts {
  /** Millisecondes par caractère. */
  speed?: number;
  voice?: boolean;
  /** Tout afficher d'un coup (animations réduites). */
  instant?: boolean;
  /** Appelé à chaque syllabe prononcée : pour faire bouger la bouche. */
  onSyllable?: () => void;
  onDone?: () => void;
}

/** La pause après un caractère : la ponctuation respire. */
export function pauseAfter(ch: string, speed: number): number {
  if (".!?…".includes(ch)) return speed * 11;
  if (",;:".includes(ch)) return speed * 6;
  if (ch === " ") return speed * 0.7;
  return speed;
}

export function useTypewriter(text: string, { speed = 30, voice = true, instant = false, onSyllable, onDone }: TypeOpts = {}) {
  const chars = useMemo(() => Array.from(text), [text]);
  const [count, setCount] = useState(instant ? chars.length : 0);
  const cb = useRef({ onSyllable, onDone });
  cb.current = { onSyllable, onDone };
  const run = useRef<{ timer: number; finished: boolean }>({ timer: 0, finished: false });

  useEffect(() => {
    const state = { timer: 0, finished: false };
    run.current = state;
    const finish = () => {
      if (state.finished) return;
      state.finished = true;
      setCount(chars.length);
      cb.current.onDone?.();
    };
    if (instant || !chars.length) {
      finish();
      return;
    }
    setCount(0);
    let i = 0;
    const ending = text.trim().slice(-1);
    const step = () => {
      if (state.finished) return;
      i += 1;
      setCount(i);
      const ch = chars[i - 1];
      if (voice && isVoiced(ch) && i % 2 === 1) {
        audio.say({ ch, progress: i / chars.length, ending });
        cb.current.onSyllable?.();
      }
      if (i >= chars.length) return finish();
      state.timer = window.setTimeout(step, pauseAfter(ch, speed));
    };
    state.timer = window.setTimeout(step, 140);
    return () => {
      state.finished = true;
      window.clearTimeout(state.timer);
    };
  }, [text, chars, instant, speed, voice]);

  /** Affiche tout, tout de suite (le joueur a touché l'écran pendant que ça écrivait). */
  const skip = useCallback(() => {
    const state = run.current;
    if (state.finished) return;
    state.finished = true;
    window.clearTimeout(state.timer);
    setCount(chars.length);
    cb.current.onDone?.();
  }, [chars.length]);

  return { shown: chars.slice(0, count).join(""), rest: chars.slice(count).join(""), done: count >= chars.length, skip };
}
