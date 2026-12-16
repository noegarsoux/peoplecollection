"use client";
/**
 * La seule pièce du module que l'application connaît : une ligne dans app/layout.tsx.
 *
 * FeelRoot ne dessine rien dans la page de l'application. Il écoute (réseau, clics, écran),
 * joue les sons et les vibrations, et pose par-dessus ses propres écrans quand il le faut :
 * le prologue à la première visite, Jetable pendant la partie, les réglages, l'installation.
 *
 * Tout ce qui est lourd (prologue, Jetable, réglages) est chargé à part, seulement quand on en a besoin.
 * Retirer `<FeelRoot />` du layout retire tout le module, sans rien casser.
 */
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { feel } from "./api.ts";
import { audio } from "./audio/engine.ts";
import { history, on, type Who } from "./bus.ts";
import { fontVars } from "./fonts.ts";
import { setHapticsAllowed } from "./haptics.ts";
import "./motion/feel.css";
import type { PrologueEnd } from "./onboarding/Prologue";
import { armInstall } from "./pwa/install.ts";
import { HANDOFF_KEY, SESSION_KEY, prefs, progress, reducedMotion } from "./settings.ts";
import { installDirector } from "./signals/director.ts";
import { installDomSignals } from "./signals/dom.ts";
import { installNetTap } from "./signals/net.ts";

// Dès le chargement du script, avant le premier appel réseau de l'application.
if (typeof window !== "undefined") {
  installNetTap();
  armInstall();
}

const Prologue = dynamic(() => import("./onboarding/Prologue"), { ssr: false });
const Companion = dynamic(() => import("./jetable/Companion"), { ssr: false });
const OfflineGate = dynamic(() => import("./pwa/OfflineGate"), { ssr: false });
const Pwa = dynamic(() => import("./pwa/Pwa"), { ssr: false });

/** Pages où l'on ne joue pas : quelqu'un vient y demander le retrait de sa photo. Ni son, ni vibration, ni mascotte. */
const SOBER = /^\/(retrait|revendiquer)(\/|$)/;

type Intro = "none" | "wait" | "play" | "handoff";

function lastBoot(): Who | null {
  const log = history();
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i].e;
    if (e.type === "boot") return e.who;
  }
  return null;
}

/** Lève le rideau des premières secondes (voir motion/feel.css). */
function liftCurtain(): void {
  const html = document.documentElement;
  if (!html.dataset.feelIntro) return;
  html.dataset.feelIntro = "lift";
  window.setTimeout(() => {
    if (html.dataset.feelIntro === "lift") delete html.dataset.feelIntro;
  }, 500);
}

/** L'écran d'accueil de l'application propose l'inscription par défaut : on bascule sur la connexion. */
function showLogin(): void {
  try {
    const marked = document.querySelector<HTMLElement>('[data-feel-role="login-switch"]');
    const guess = Array.from(document.querySelectorAll<HTMLElement>(".landing button, .landing [role='tab']")).find((b) => /déjà un compte/i.test(b.textContent ?? ""));
    const button = marked ?? guess;
    button?.click();
    button?.closest("section, form, div")?.scrollIntoView({ block: "center" });
  } catch {
    /* L'écran a changé : le joueur trouvera le bouton lui-même. */
  }
}

export default function FeelRoot() {
  const pathname = usePathname() ?? "/";
  const home = pathname === "/";
  const sober = SOBER.test(pathname);
  const [who, setWho] = useState<Who | null>(null);
  const [intro, setIntro] = useState<Intro>("none");
  const [replay, setReplay] = useState(false);
  const leaving = useRef(false);

  // Qui est devant l'écran ? L'écoute du réseau le sait dès que l'application a demandé /api/me.
  useEffect(() => {
    const seen = lastBoot();
    if (seen) setWho(seen);
    return on("boot", (e) => setWho(e.who));
  }, []);

  // Le rideau a-t-il été tiré avant le premier affichage ?
  useEffect(() => {
    const html = document.documentElement;
    const v = html.dataset.feelIntro;
    if (!v) return;
    if (!home) {
      delete html.dataset.feelIntro;
      return;
    }
    html.dataset.feelIntro = "live";
    if (v === "handoff") {
      try {
        sessionStorage.removeItem(HANDOFF_KEY);
      } catch {
        /* Pas de stockage : rien à nettoyer. */
      }
      setIntro("handoff");
    } else setIntro("wait");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Rideau tiré : on attend de savoir qui est là avant de montrer quoi que ce soit.
  useEffect(() => {
    if (intro === "wait") {
      if (who === "user" || who === "nodb") {
        // Déjà un compte (autre appareil, stockage vidé) : pas de prologue, on ne le reproposera pas.
        if (who === "user" && progress.get().prologue === "todo") progress.set({ prologue: "skipped" });
        liftCurtain();
        setIntro("none");
        return;
      }
      if (who === "anon" || who === "offline") {
        setIntro("play");
        return;
      }
      const t = window.setTimeout(() => setIntro("play"), 4000);
      return () => window.clearTimeout(t);
    }
    if (intro === "handoff") {
      if (who) {
        liftCurtain();
        setIntro("none");
        return;
      }
      const t = window.setTimeout(() => {
        liftCurtain();
        setIntro("none");
      }, 5000);
      return () => window.clearTimeout(t);
    }
  }, [intro, who]);

  // Son, vibrations, animations : on suit les réglages du joueur et ceux du téléphone.
  useEffect(() => {
    audio.arm();
    const apply = () => {
      const p = prefs.get();
      audio.configure({ enabled: p.sound && !sober, volume: p.volume });
      setHapticsAllowed(!sober);
      const reduced = reducedMotion();
      const html = document.documentElement;
      html.dataset.feelMotion = reduced ? "reduced" : "full";
      if (reduced) delete html.dataset.feelAnim;
      else html.dataset.feelAnim = "on";
    };
    apply();
    const off = prefs.subscribe(apply);
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    mq?.addEventListener?.("change", apply);
    return () => {
      off();
      mq?.removeEventListener?.("change", apply);
    };
  }, [sober]);

  // Les oreilles du module : clics, apparitions à l'écran, et le chef d'orchestre qui en fait des sensations.
  useEffect(() => {
    if (sober) return;
    const offDom = installDomSignals();
    const offDirector = installDirector();
    return () => {
      offDirector();
      offDom();
    };
  }, [sober]);

  // Une visite de plus, comptée une fois par onglet. Et la poignée de débogage.
  useEffect(() => {
    (window as unknown as { __feel?: typeof feel }).__feel = feel;
    try {
      if (sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
      progress.set((p) => ({ sessions: p.sessions + 1 }));
    } catch {
      /* Pas de stockage : on ne compte pas. */
    }
  }, []);

  // « Revoir le tutoriel », depuis les réglages ou depuis un autre module.
  useEffect(() => on("ui", (e) => e.open === "tutorial" && setReplay(true)), []);

  const end = useCallback((how: PrologueEnd) => {
    if (how === "replayed") return setReplay(false);
    if (leaving.current) return;
    if (how === "registered") {
      leaving.current = true;
      progress.set({ prologue: "done" });
      // Le compte existe. On laisse la dernière phrase se lire, puis l'application redémarre, connectée, derrière le rideau.
      window.setTimeout(() => {
        try {
          sessionStorage.setItem(HANDOFF_KEY, "1");
        } catch {
          /* Sans stockage, l'écran clignotera une fois : tant pis. */
        }
        document.documentElement.dataset.feelIntro = "handoff";
        window.location.reload();
      }, 2400);
      return;
    }
    // « J'ai déjà un compte » : on rend la main à l'écran de connexion de l'application.
    progress.set({ prologue: "skipped" });
    setIntro("none");
    liftCurtain();
    window.setTimeout(showLogin, 80);
  }, []);

  const opened = useCallback(() => {
    const html = document.documentElement;
    if (html.dataset.feelIntro) html.dataset.feelIntro = "open";
  }, []);

  const playing = (home && intro === "play") || replay;
  return (
    <div className={`feel-root ${fontVars}`}>
      {playing && <Prologue key={replay ? "replay" : "intro"} replay={replay} onEnd={end} onReady={replay ? undefined : opened} />}
      {home && who === "user" && intro === "none" && <Companion hidden={replay} />}
      {home && who === "offline" && intro === "none" && !replay && <OfflineGate />}
      {!sober && <Pwa />}
    </div>
  );
}
