"use client";
/**
 * La révélation d'une carte du tutoriel : dos de carte, suspense, flash, retournement.
 *
 * L'aura grimpe les raretés une à une (une note par palier, la même gamme que le module cartes),
 * s'arrête sur la bonne, puis la carte se retourne. C'est la boucle qui rend le jeu addictif :
 * on montre tout de suite au joueur à quoi ressemble « tomber sur une rare ».
 *
 * La carte elle-même est le `TCard` de l'application : le tutoriel montre toujours le vrai rendu.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { TCard } from "@/components/ui";
import { RARITIES, rarityIndex } from "../../../lib/game.ts";
import { audio } from "../audio/engine.ts";
import { hapticReveal, vibrate } from "../haptics.ts";
import { Jetable, type JetableHandle, type Mood } from "../jetable/Jetable";
import { REVELATION, type Line } from "../jetable/lines.ts";
import { RANK_COLORS, burstFrom, flash } from "../motion/fx.ts";
import { reducedMotion } from "../settings.ts";
import { HapticZone } from "../ui/HapticZone";
import { Dialogue } from "./Dialogue";
import type { TutoCard } from "./tutoCards.ts";

type Stage = "sealed" | "climb" | "open";

export function Revelation({ card, after, onDone }: { card: TutoCard; after: Line[]; onDone: () => void }) {
  const rank = rarityIndex(card.rarity);
  const [stage, setStage] = useState<Stage>("sealed");
  const [step, setStep] = useState(-1);
  const [settled, setSettled] = useState(false);
  const [mood, setMood] = useState<Mood>("plisse");
  const holder = useRef<HTMLDivElement>(null);
  const jet = useRef<JetableHandle>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const open = useCallback(() => {
    if (stage !== "sealed") return;
    audio.unlock();
    setStage("climb");
    const quick = reducedMotion();
    const beat = quick ? 0 : 430;
    // Un palier par rareté, jusqu'à la bonne.
    for (let i = 0; i <= rank; i++) {
      timers.current.push(
        window.setTimeout(() => {
          setStep(i);
          audio.play("reveal.step", { rank: i });
          vibrate(12 + i * 6);
        }, i * beat),
      );
    }
    timers.current.push(
      window.setTimeout(
        () => {
          setStage("open");
          audio.play("reveal.final", { rank });
          hapticReveal(rank);
          jet.current?.flash();
          flash(0.5 + rank * 0.1);
          if (holder.current && rank >= 1) burstFrom(holder.current, { rank });
          setMood(rank >= 3 ? "surpris" : "blase");
        },
        (rank + 1) * beat + (quick ? 0 : 260),
      ),
    );
  }, [rank, stage]);

  const shownRank = Math.max(0, step);
  return (
    <div className="pl-step pl-rev" data-stage={stage} style={{ ["--aura" as string]: RANK_COLORS[stage === "open" ? rank : shownRank] }}>
      <div className="pl-rev-top">
        <p className={`pl-rarity${stage === "sealed" ? " is-hidden" : ""}`} key={stage === "open" ? "open" : step} aria-live="polite">
          {stage === "sealed" ? " " : RARITIES[stage === "open" ? rank : shownRank].label}
        </p>
      </div>

      <div className="pl-rev-holder big" ref={holder}>
        <span className="pl-rev-aura" key={`a${step}`} aria-hidden="true" />
        <div className="pl-rev-flip">
          <button type="button" className="pl-rev-back" data-sound="card.flip" onClick={open} disabled={stage !== "sealed"} aria-label={REVELATION.hint}>
            <svg viewBox="0 0 63 88" aria-hidden="true">
              <rect x="4.5" y="4.5" width="54" height="79" rx="4" fill="none" stroke="#fff1ea" strokeWidth="0.8" opacity="0.7" />
              <path d="M31.5 22 Q 33.4 42 53 44 Q 33.4 46 31.5 66 Q 29.6 46 10 44 Q 29.6 42 31.5 22 Z" fill="#ffd400" stroke="#1a0d0d" strokeWidth="1.6" strokeLinejoin="round" />
              <text x="32.2" y="14.5" textAnchor="middle">PEOPLE</text>
              <text x="32.2" y="77" textAnchor="middle">COLLECTION</text>
            </svg>
          </button>
          <div className="pl-rev-front" aria-hidden={stage !== "open"}>
            <TCard card={card} size="big" />
          </div>
        </div>
      </div>

      <div className="pl-rev-bottom">
        {stage === "sealed" && <p className="pl-mono pl-pulse">{REVELATION.hint}</p>}
        {stage === "open" && (
          <>
            <div className="pl-coach">
              <Jetable ref={jet} mood={mood} size={84} sticker follow={false} />
              <div className="pl-bubble">
                <Dialogue lines={after} tap={false} compact onMood={setMood} onSyllable={() => jet.current?.syllable()} onSettled={() => setSettled(true)} />
              </div>
            </div>
            <HapticZone block>
              <button type="button" className={`pl-cta${settled ? "" : " is-waiting"}`} data-sound="tap.primary" onClick={onDone}>
                {REVELATION.keep}
              </button>
            </HapticZone>
          </>
        )}
      </div>
    </div>
  );
}
