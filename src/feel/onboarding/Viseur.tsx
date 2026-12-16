"use client";
/**
 * L'entraînement : un viseur, une rue, quelqu'un qui passe. On déclenche quand il est dans le cadre.
 *
 * C'est le geste du jeu, sans l'appareil photo du téléphone ni personne de réel :
 * viser, attendre le bon moment, déclencher, découvrir la carte.
 * Les règles (positions, verdicts) sont dans scoring.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audio } from "../audio/engine.ts";
import { haptic } from "../haptics.ts";
import { Jetable, type JetableHandle, type Mood } from "../jetable/Jetable";
import { ENTRAINEMENT, type Line } from "../jetable/lines.ts";
import { HapticZone } from "../ui/HapticZone";
import { ART_COLORS, RUE, SUBJECTS, type Subject } from "./art.ts";
import { Dialogue } from "./Dialogue";
import { PASSES, inFocus, isHit, judge, passLength, positionAt, slowFactor, type Verdict } from "./scoring.ts";

const LIT = Object.fromEntries(Object.entries(ART_COLORS).map(([k, v]) => [`--c-${k}`, v])) as React.CSSProperties;

const pickLine = (pool: Line[], n: number) => pool[n % pool.length];

export function Viseur({ round, onCaptured }: { round: 0 | 1; onCaptured: (verdict: Verdict) => void }) {
  const pass = PASSES[round];
  const subject: Subject = SUBJECTS[round === 0 ? "figurant" : "livreur"];
  const [phase, setPhase] = useState<"live" | "shot" | "won">("live");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [misses, setMisses] = useState(0);
  const [lines, setLines] = useState<Line[]>(() => [round === 0 ? ENTRAINEMENT.intro : ENTRAINEMENT.second]);
  const [mood, setMood] = useState<Mood>("neutre");
  const frame = useRef<HTMLDivElement>(null);
  const subj = useRef<HTMLDivElement>(null);
  const jet = useRef<JetableHandle>(null);
  const live = useRef({ t0: 0, x: null as number | null, focused: false, entered: false, slow: 1, raf: 0, on: false });
  const timers = useRef<number[]>([]);
  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
  const art = useMemo(() => ({ __html: subject.art }), [subject]);
  const street = useMemo(() => ({ __html: RUE }), []);

  // La boucle du passage : le passant traverse, sort, puis repasse.
  useEffect(() => {
    if (phase !== "live") return;
    const s = live.current;
    s.on = true;
    s.t0 = performance.now();
    s.focused = false;
    s.entered = false;
    s.slow = slowFactor(misses);
    const tick = (now: number) => {
      if (!s.on) return;
      let t = (now - s.t0) / 1000;
      if (t > passLength(pass, s.slow) + 0.5) {
        s.t0 = now;
        s.entered = false;
        s.focused = false;
        t = 0;
      }
      const x = positionAt(pass, t, s.slow);
      s.x = x;
      const el = subj.current;
      if (el) {
        el.style.visibility = x === null ? "hidden" : "visible";
        if (x !== null) el.style.left = `${(x * 100).toFixed(2)}%`;
      }
      if (x !== null && !s.entered) {
        s.entered = true;
        audio.play("whoosh", { pan: pass.dir });
      }
      const focus = inFocus(x);
      if (focus !== s.focused) {
        s.focused = focus;
        frame.current?.classList.toggle("is-focus", focus);
        if (focus) audio.play("focus.lock");
      }
      s.raf = requestAnimationFrame(tick);
    };
    s.raf = requestAnimationFrame(tick);
    return () => {
      s.on = false;
      cancelAnimationFrame(s.raf);
    };
  }, [phase, pass, misses]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const shoot = useCallback(() => {
    if (phase !== "live") return;
    const s = live.current;
    s.on = false;
    cancelAnimationFrame(s.raf);
    const v = judge(s.x, pass.dir);
    setPhase("shot");
    audio.play("shutter");
    haptic("shutter");
    jet.current?.shoot();
    jet.current?.flash();
    const f = frame.current;
    if (f) {
      f.classList.remove("is-flashing");
      void f.offsetWidth;
      f.classList.add("is-flashing", "is-lit");
    }
    later(120, () => audio.play("flash.pop"));
    later(620, () => {
      setVerdict(v);
      if (isHit(v)) {
        audio.play("judge");
        haptic("success");
        setMood(v === "parfait" ? "surpris" : "blase");
        setLines([pickLine(ENTRAINEMENT[v as "parfait" | "correct" | "juste"], round)]);
        setPhase("won");
      } else {
        audio.play("fail");
        haptic("warning");
        const n = misses + 1;
        const pool = ENTRAINEMENT[v as "tot" | "tard" | "vide"];
        setLines(n === 3 ? [ENTRAINEMENT.slow] : [pickLine(pool, misses)]);
        later(1900, () => {
          frame.current?.classList.remove("is-lit", "is-flashing", "is-focus");
          setVerdict(null);
          setMisses(n);
          setPhase("live");
        });
      }
    });
  }, [phase, pass.dir, misses, round]);

  // Au clavier : Espace ou Entrée déclenche.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat && phase === "live") {
        const t = e.target as HTMLElement | null;
        if (t && t.tagName === "BUTTON" && !t.classList.contains("pl-shutter")) return;
        e.preventDefault();
        shoot();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, shoot]);

  const hit = verdict && isHit(verdict);
  const label = verdict ? ENTRAINEMENT.verdict[hit ? (verdict as "parfait" | "correct" | "juste") : "rate"] : "";
  return (
    <div className="pl-step pl-jeu" data-phase={phase}>
      <div className="pl-vf" ref={frame}>
        <svg className="pl-vf-street" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" dangerouslySetInnerHTML={street} />
        <div className={`pl-subj${subject.facing !== pass.dir ? " is-flipped" : ""}`} ref={subj} style={{ visibility: "hidden", aspectRatio: `${subject.w} / ${subject.h}` }} aria-hidden="true">
          <svg viewBox={`0 0 ${subject.w} ${subject.h}`} style={LIT} dangerouslySetInnerHTML={art} />
        </div>
        <div className="pl-vf-flash" aria-hidden="true" />
        <div className="pl-vf-hud" aria-hidden="true">
          <i className="c tl" />
          <i className="c tr" />
          <i className="c bl" />
          <i className="c br" />
          <span className="pl-vf-focus" />
          <span className="pl-mono pl-vf-a">
            {ENTRAINEMENT.title} {round + 1}/2
          </span>
          <span className="pl-mono pl-vf-b">Pose 0{round + 1}</span>
          <span className="pl-mono pl-vf-c">
            <b />
            Flash prêt
          </span>
        </div>
        {verdict && (
          <div className={`pl-verdict${hit ? " is-hit" : " is-miss"}`} role="status">
            {label}
          </div>
        )}
      </div>

      <div className="pl-coach">
        <Jetable ref={jet} mood={mood} size={84} sticker follow={false} counter={`0${2 - round}`} />
        <div className="pl-bubble">
          <Dialogue lines={lines} tap={false} compact onMood={setMood} onSyllable={() => jet.current?.syllable()} />
        </div>
      </div>

      <div className="pl-trigger">
        {phase === "won" ? (
          <HapticZone block>
            <button type="button" className="pl-cta" data-sound="tap.primary" onClick={() => onCaptured(verdict ?? "correct")} autoFocus>
              Développer la photo
            </button>
          </HapticZone>
        ) : (
          <>
            <HapticZone>
              <button
                type="button"
                className="pl-shutter"
                data-sound="none"
                aria-label={ENTRAINEMENT.shutter}
                disabled={phase !== "live"}
                onPointerDown={(e) => {
                  if (e.button > 0) return;
                  shoot();
                }}
                onClick={(e) => {
                  // Activation sans pointeur (lecteur d'écran) : le clic fait foi.
                  if (e.detail === 0) shoot();
                }}
              >
                <span />
              </button>
            </HapticZone>
            <span className="pl-mono pl-trigger-hint">{misses >= 3 ? "Ralenti activé" : ENTRAINEMENT.shutter}</span>
          </>
        )}
      </div>
    </div>
  );
}
