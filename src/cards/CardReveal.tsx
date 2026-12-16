"use client";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { PersonCard } from "./PersonCard";
import { cardFonts } from "./fonts";
import { burst } from "./particles";
import { RARITY, RARITY_ORDER, rarityRank } from "./rarity";
import { revealSound } from "./sound";
import type { CardView } from "./types";
import { enableGyro } from "./useTilt";
import s from "./CardReveal.module.css";

export interface CardRevealProps {
  card: CardView;
  /** Largeur de la carte en px. */
  width?: number;
  sound?: boolean;
  /** Lance la révélation sans attendre le tap. */
  autoStart?: boolean;
  /** Pose la scène sur son propre fond sombre (à utiliser hors d'une page sombre). */
  backdrop?: boolean;
  onRevealed?: () => void;
}

type Stage = "sealed" | "charging" | "revealed";

/**
 * La révélation d'une carte, pensée comme un tirage photo.
 *
 * 1. La carte arrive de dos. Un tap la lance.
 * 2. L'aura grimpe les raretés une à une, de plus en plus lentement :
 *    à chaque palier on ne sait pas si elle va encore monter.
 * 3. Flash d'appareil photo, la carte se retourne, les éclats partent.
 */
export function CardReveal({ card, width = 300, sound = true, autoStart = false, backdrop = false, onRevealed }: CardRevealProps) {
  const rank = rarityRank(card.rarity);
  const spec = RARITY[card.rarity];
  const [stage, setStage] = useState<Stage>("sealed");
  const [step, setStep] = useState(-1);
  const [flash, setFlash] = useState(0);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const timers = useRef<number[]>([]);
  const stopBurst = useRef<(() => void) | null>(null);
  const done = useRef(onRevealed);
  done.current = onRevealed;

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      stopBurst.current?.();
    },
    [],
  );

  const start = useCallback(() => {
    if (stage !== "sealed") return;
    void enableGyro();
    if (sound) revealSound.unlock();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
    const reveal = () => {
      setFlash((f) => f + 1);
      setStage("revealed");
      if (sound) revealSound.shutter(rank);
      navigator.vibrate?.(rank >= 4 ? [30, 40, 30, 40, 120] : rank >= 2 ? [30, 40, 60] : 30);
      if (canvas.current && !reduce) {
        stopBurst.current = burst(canvas.current, spec.sparks, 26 + rank * 34, 0.7 + rank * 0.16);
      }
      later(() => done.current?.(), 900);
    };
    if (reduce) return reveal();

    setStage("charging");
    let t = 0;
    for (let i = 0; i <= rank; i++) {
      later(() => {
        setStep(i);
        if (sound) revealSound.step(i);
        navigator.vibrate?.(12 + i * 6);
      }, t);
      // Chaque palier dure un peu plus longtemps que le précédent : le suspense monte.
      t += 300 + i * 95;
    }
    later(reveal, t + 120);
  }, [stage, sound, rank, spec]);

  useEffect(() => {
    if (autoStart) start();
  }, [autoStart, start]);

  const tierColor = step >= 0 ? RARITY[RARITY_ORDER[step]].color : "#ff3b2f";
  const revealed = stage === "revealed";

  return (
    <div
      className={`${s.stage} ${cardFonts}`}
      data-stage={stage}
      data-rank={rank}
      data-backdrop={backdrop ? "true" : undefined}
      style={{ ["--w" as string]: `${width}px`, ["--aura" as string]: revealed ? spec.color : tierColor, ["--step" as string]: Math.max(0, step) } as CSSProperties}
    >
      <div className={s.rays} />
      <div className={s.aura} key={`a${step}`} />
      <div className={s.ring} key={`r${step}`} />

      <div
        className={s.holder}
        role={revealed ? undefined : "button"}
        tabIndex={revealed ? -1 : 0}
        aria-label={revealed ? undefined : "Révéler la carte"}
        onClick={start}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && start()}
      >
        <div className={s.shaker} key={`s${step}`}>
          <PersonCard card={card} flipped={!revealed} tilt={revealed ? "full" : "none"} idle={revealed} />
        </div>
      </div>

      <canvas ref={canvas} className={s.canvas} />

      <div className={s.caption} aria-live="polite">
        {stage === "sealed" && <p className={s.hint}>Touche la carte</p>}
        {stage === "charging" && (
          <p className={s.climb} key={step}>
            {step >= 0 ? RARITY[RARITY_ORDER[step]].label : "…"}
          </p>
        )}
        {revealed && (
          <div className={s.result}>
            <p className={s.tier} aria-label={spec.label}>
              {Array.from(spec.label).map((ch, i) => (
                <span key={i} style={{ animationDelay: `${0.25 + i * 0.035}s` }} aria-hidden="true">
                  {ch === " " ? " " : ch}
                </span>
              ))}
            </p>
            <p className={s.sub}>
              {card.holo ? "Version holo · " : ""}
              {spec.material}
            </p>
          </div>
        )}
      </div>

      {flash > 0 && <div className={s.flash} key={flash} />}
    </div>
  );
}
