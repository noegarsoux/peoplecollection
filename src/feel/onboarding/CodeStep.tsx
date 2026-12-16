"use client";
/**
 * Le code du photographe. Quatre règles, une par une, à jurer doigt maintenu.
 *
 * Le jeu consiste à photographier des inconnus : c'est ici que le joueur apprend
 * ce qui ne se fait pas, avant sa première photo, et qu'il s'y engage par un geste.
 * Le ton change exprès : Jetable arrête de plaisanter.
 */
import { useMemo, useRef, useState } from "react";
import { Jetable, type JetableHandle, type Mood } from "../jetable/Jetable";
import { CODE, fill } from "../jetable/lines.ts";
import { rarityVars } from "../rarity.ts";
import { shake } from "../motion/fx.ts";
import { progress } from "../settings.ts";
import { HapticZone } from "../ui/HapticZone";
import { HoldButton } from "../ui/HoldButton";
import { Dialogue } from "./Dialogue";

export function CodeStep({ onDone }: { onDone: () => void }) {
  const [n, setN] = useState(0);
  const [mood, setMood] = useState<Mood>("neutre");
  const [settled, setSettled] = useState(false);
  const [stamping, setStamping] = useState(false);
  const jet = useRef<JetableHandle>(null);
  const cards = useRef<HTMLOListElement>(null);
  const total = CODE.rules.length;
  const finished = n >= total;
  const done = useMemo(() => [{ ...CODE.done, text: fill(CODE.done.text, rarityVars(0)) }], []);

  const swear = () => {
    const el = cards.current?.children[n] as HTMLElement | undefined;
    if (el) shake(el);
    jet.current?.hop();
    const next = n + 1;
    setStamping(true);
    // Le tampon reste une seconde sous les yeux avant la règle suivante.
    window.setTimeout(() => {
      setStamping(false);
      setN(next);
    }, 950);
    if (next >= total) progress.set({ codeAt: Date.now() });
  };

  return (
    <div className="pl-step pl-code">
      <div className="pl-code-head">
        <Jetable ref={jet} mood={mood} size={92} sticker follow={false} />
        <div>
          <p className="pl-mono">{CODE.progress(Math.min(n + (finished ? 0 : 1), total), total)}</p>
          <h2 className="pl-title pl-title-s">{CODE.title}</h2>
        </div>
      </div>

      <ol className="pl-rules" ref={cards}>
        {CODE.rules.map((r, i) => (
          <li key={r.id} className="pl-rule" data-state={i < n ? "sworn" : i === n ? "current" : "todo"} aria-hidden={i > n}>
            <span className="pl-rule-n pl-mono">{String(i + 1).padStart(2, "0")}</span>
            <h3>{r.title}</h3>
            <p>{r.text}</p>
            {(i < n || (i === n && stamping)) && (
              <span className={`pl-stamp${i === n ? " pl-stamp-big" : ""}`} aria-label={CODE.sworn}>
                {CODE.sworn}
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="pl-code-foot">
        {finished ? (
          <>
            <div className="pl-bubble pl-bubble-wide">
              <Dialogue lines={done} tap={false} compact onMood={setMood} onSyllable={() => jet.current?.syllable()} onSettled={() => setSettled(true)} />
            </div>
            <HapticZone block>
              <button type="button" className={`pl-cta${settled ? "" : " is-waiting"}`} data-sound="tap.primary" onClick={onDone}>
                Continuer
              </button>
            </HapticZone>
          </>
        ) : (
          <HoldButton key={n} label={CODE.hold} onDone={swear} disabled={stamping} />
        )}
      </div>
    </div>
  );
}
