"use client";
/**
 * Le prologue : les premières minutes du jeu, avant même de créer un compte.
 *
 *   seuil → rencontre → entraînement (2 photos, 2 cartes) → le code → le casier (compte)
 *
 * Tout se joue dans le navigateur, sans réseau, jusqu'à la création du compte.
 * « Passer » saute la rencontre et l'entraînement, jamais le code : dans un jeu où l'on photographie
 * des inconnus, les quatre règles se lisent et se jurent, même quand on est pressé.
 * « J'ai déjà un compte » rend la main à l'écran de connexion.
 * Rejoué depuis les réglages (mode `replay`), il s'arrête après le code.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { audio } from "../audio/engine.ts";
import { emit } from "../bus.ts";
import { haptic } from "../haptics.ts";
import { Jetable, type JetableHandle, type Mood } from "../jetable/Jetable";
import { CARTES_TUTO, PASSER, RENCONTRE, fill } from "../jetable/lines.ts";
import { flash } from "../motion/fx.ts";
import { rarityIndex } from "../../../lib/game.ts";
import { rarityVars } from "../rarity.ts";
import { prefs } from "../settings.ts";
import { Casier } from "./Casier";
import { CodeStep } from "./CodeStep";
import { Dialogue } from "./Dialogue";
import "./prologue.css";
import { Revelation } from "./Revelation";
import { Seuil } from "./Seuil";
import { rarityPercent, tutoCards } from "./tutoCards.ts";
import { Viseur } from "./Viseur";

type Step = "seuil" | "rencontre" | "jeu1" | "carte1" | "jeu2" | "carte2" | "code" | "casier";
const ORDER: Step[] = ["seuil", "rencontre", "jeu1", "carte1", "jeu2", "carte2", "code", "casier"];
const CHAPTERS: { label: string; steps: Step[] }[] = [
  { label: "Rencontre", steps: ["rencontre"] },
  { label: "Entraînement", steps: ["jeu1", "carte1", "jeu2", "carte2"] },
  { label: "Le code", steps: ["code"] },
  { label: "Casier", steps: ["casier"] },
];

export type PrologueEnd = "registered" | "login" | "replayed";

export interface PrologueProps {
  /** Rejoué depuis les réglages : pas de seuil, pas de création de compte. */
  replay?: boolean;
  onEnd: (how: PrologueEnd) => void;
  /** Appelé quand l'écran est prêt à être vu (polices chargées). */
  onReady?: () => void;
}

export default function Prologue({ replay = false, onEnd, onReady }: PrologueProps) {
  const [step, setStep] = useState<Step>(replay ? "rencontre" : "seuil");
  const [ready, setReady] = useState(false);
  const [mood, setMood] = useState<Mood>("surpris");
  const [sound, setSound] = useState(() => prefs.get().sound);
  const root = useRef<HTMLDivElement>(null);
  const jet = useRef<JetableHandle>(null);
  const cards = useMemo(() => tutoCards(), []);
  const chapters = replay ? CHAPTERS.slice(0, 3) : CHAPTERS;

  const go = useCallback((s: Step) => {
    setStep(s);
    emit({ type: "tuto", step: s });
  }, []);
  const next = useCallback(() => {
    const i = ORDER.indexOf(step);
    const to = ORDER[i + 1];
    if (!to || (replay && to === "casier")) return onEnd("replayed");
    go(to);
  }, [go, onEnd, replay, step]);

  // On ne lève le rideau qu'une fois les polices arrivées : l'écran titre ne doit pas changer de visage sous les yeux.
  const readyCb = useRef(onReady);
  readyCb.current = onReady;
  useEffect(() => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      setReady(true);
      readyCb.current?.();
    };
    const limit = window.setTimeout(go, 1800);
    // Deux images plus tard, le navigateur sait quelles polices cet écran réclame.
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => (document.fonts?.ready ?? Promise.resolve()).then(go, go)));
    return () => {
      done = true;
      window.clearTimeout(limit);
      cancelAnimationFrame(raf);
    };
  }, []);

  // Tant que le prologue est à l'écran, le reste de la page ne défile pas et n'attrape pas le clavier.
  useEffect(() => {
    const html = document.documentElement;
    const before = html.style.overflow;
    html.style.overflow = "hidden";
    const others = Array.from(document.body.children).filter((el) => el !== root.current?.parentElement && !el.contains(root.current) && !el.classList.contains("feel-fx"));
    others.forEach((el) => el.setAttribute("inert", ""));
    emit({ type: "tuto", step: replay ? "replay" : "seuil" });
    return () => {
      html.style.overflow = before;
      others.forEach((el) => el.removeAttribute("inert"));
    };
  }, [replay]);

  const start = () => {
    // Premier geste du joueur : le son se débloque, le flash part, Jetable ouvre l'œil.
    audio.unlock();
    audio.play("boot");
    haptic("heavy");
    flash(0.9);
    go("rencontre");
  };

  const toggleSound = () => {
    const on = !sound;
    setSound(on);
    prefs.set({ sound: on });
    if (on) {
      audio.unlock();
      audio.play("toggle.on");
    }
  };

  const chapter = chapters.findIndex((c) => c.steps.includes(step));
  // Les répliques sur les deux cartes : nom de rareté et probabilité viennent des règles du jeu.
  const after = useMemo(() => {
    const told = (who: "figurant" | "livreur") => {
      const rarity = cards[who].rarity;
      const vars = { ...rarityVars(rarityIndex(rarity)), pct: String(rarityPercent(rarity)).replace(".", ",") };
      return CARTES_TUTO[who].after.map((l) => ({ ...l, text: fill(l.text, vars) }));
    };
    return { figurant: told("figurant"), livreur: told("livreur") };
  }, [cards]);

  return (
    <div className="pl" ref={root} data-step={step} data-ready={ready ? "1" : "0"} role="dialog" aria-modal="true" aria-label="Prologue de People Collection">
      <header className="pl-top">
        <div className="pl-chapters" aria-hidden={step === "seuil"}>
          {step !== "seuil" && (
            <>
              <span className="pl-mono">{chapters[Math.max(0, chapter)]?.label}</span>
              <span className="pl-dots" aria-hidden="true">
                {chapters.map((c, i) => (
                  <i key={c.label} className={i < chapter ? "is-done" : i === chapter ? "is-on" : ""} />
                ))}
              </span>
            </>
          )}
        </div>
        <div className="pl-tools">
          <button type="button" className="pl-tool" data-sound="none" onClick={toggleSound} aria-pressed={sound} aria-label={sound ? "Couper le son" : "Activer le son"}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" />
              {sound ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : <path d="M16 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
            </svg>
          </button>
          {(replay || (step !== "seuil" && step !== "code" && step !== "casier")) && (
            <button type="button" className="pl-tool pl-skip" onClick={() => (replay ? onEnd("replayed") : go("code"))}>
              {replay ? "Fermer" : PASSER}
            </button>
          )}
        </div>
      </header>

      <div className="pl-scene">
        {step === "seuil" && <Seuil onStart={start} onLogin={() => onEnd("login")} />}

        {step === "rencontre" && (
          <div className="pl-step pl-rencontre">
            <div className="pl-hero">
              <Jetable ref={jet} mood={mood} size={228} sticker />
            </div>
            <Dialogue lines={RENCONTRE} onMood={setMood} onSyllable={() => jet.current?.syllable()} onDone={next} />
          </div>
        )}

        {step === "jeu1" && <Viseur key="jeu1" round={0} onCaptured={next} />}
        {step === "carte1" && <Revelation key="carte1" card={cards.figurant} after={after.figurant} onDone={next} />}
        {step === "jeu2" && <Viseur key="jeu2" round={1} onCaptured={next} />}
        {step === "carte2" && <Revelation key="carte2" card={cards.livreur} after={after.livreur} onDone={next} />}
        {step === "code" && <CodeStep onDone={next} />}
        {step === "casier" && <Casier onRegistered={() => onEnd("registered")} onLogin={() => onEnd("login")} />}
      </div>
    </div>
  );
}
