"use client";
/**
 * Jetable pendant la partie.
 *
 * Il dépasse du bord droit de l'écran, au-dessus de la barre d'onglets. Il sort pour commenter
 * (une capture, un combat, le retour du joueur), guide la toute première capture, propose
 * l'installation au bon moment, et ouvre les réglages quand on le touche.
 *
 * Tout ce qu'il sait vient du fil des événements (bus.ts). Quand il parle et pour dire quoi :
 * quips.ts (pur, testé). Ce fichier ne fait que la mise en scène.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FILM_MAX } from "../../../lib/game.ts";
import { audio } from "../audio/engine.ts";
import { history, on, type FeelEvent } from "../bus.ts";
import { haptic } from "../haptics.ts";
import { InstallSheet } from "../pwa/InstallSheet";
import { installWay, shouldOffer, snoozeInstall } from "../pwa/install.ts";
import { markSeen, prefs, progress, reducedMotion } from "../settings.ts";
import { HOOKS } from "../signals/hooks.ts";
import { Boundary } from "../ui/Boundary";
import { FeelSheet } from "../ui/FeelSheet";
import { HapticZone } from "../ui/HapticZone";
import { SettingsPanel } from "../ui/SettingsPanel";
import "./companion.css";
import { Jetable, type JetableHandle, type Mood } from "./Jetable";
import { COACH, DIVERS, INSTALL, REGLAGES, type Line } from "./lines.ts";
import { decide, mayShow, pick, remember, waitingLine, type Priority, type Quip, type QuipEnv } from "./quips.ts";
import { useTypewriter } from "./useTypewriter.ts";

interface Action {
  label: string;
  run: () => void;
  primary?: boolean;
}

interface Showing {
  quip: Quip;
  /** Reste affichée jusqu'à ce qu'on la remplace ou qu'on la ferme. */
  sticky?: boolean;
  actions?: Action[];
  /** Sélecteur de l'élément à entourer pendant que la bulle est là. */
  ring?: string;
  /** Réplique suivante, enchaînée quand celle-ci se ferme d'elle-même. */
  then?: () => void;
}

const quipOf = (id: string, line: Line, priority: Priority = 1): Quip => ({ id: `${id}#0`, family: id, line, priority });

/** Le temps de lire, une fois la phrase écrite. */
const lingerFor = (text: string) => Math.max(2400, Math.min(7000, 1200 + text.length * 48));

function Bubble({ showing, onClose, onSyllable }: { showing: Showing; onClose: () => void; onSyllable: () => void }) {
  const { quip, actions, sticky } = showing;
  const settled = useRef(false);
  const { shown, rest } = useTypewriter(quip.line.text, {
    instant: reducedMotion(),
    speed: 26,
    onSyllable,
    onDone: () => {
      settled.current = true;
    },
  });
  // Elle se ferme toute seule, sauf si elle attend une réponse.
  useEffect(() => {
    if (sticky || actions?.length) return;
    const text = quip.line.text;
    const t = window.setTimeout(onClose, text.length * 34 + lingerFor(text));
    return () => window.clearTimeout(t);
  }, [quip, sticky, actions, onClose]);

  return (
    <div className="jd-bubble" role="status">
      <button type="button" className="jd-text" data-sound="none" onClick={onClose} aria-label={`${quip.line.text} Toucher pour fermer.`}>
        <span aria-hidden="true">
          {shown}
          <span className="jd-rest">{rest}</span>
        </span>
      </button>
      {actions && actions.length > 0 && (
        <div className="jd-actions">
          {actions.map((a) => (
            <button key={a.label} type="button" className={`jd-act${a.primary ? " is-primary" : ""}`} data-sound={a.primary ? "tap.primary" : "tap.soft"} onClick={a.run}>
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Quatre équerres jaunes autour d'un élément de l'application : « c'est ici ». */
function Ring({ selector }: { selector: string }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = "";
    const loop = () => {
      const target = document.querySelector(selector);
      const node = el.current;
      if (node) {
        const r = target?.getBoundingClientRect();
        const key = r && r.width ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}` : "";
        if (key !== last) {
          last = key;
          node.style.display = key ? "block" : "none";
          if (r && key) {
            node.style.left = `${r.left - 8}px`;
            node.style.top = `${r.top - 8}px`;
            node.style.width = `${r.width + 16}px`;
            node.style.height = `${r.height + 16}px`;
          }
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [selector]);
  return <div className="jd-ring" ref={el} aria-hidden="true" style={{ display: "none" }} />;
}

export default function Companion({ hidden }: { hidden?: boolean }) {
  const p = useSyncExternalStore(prefs.subscribe, prefs.get, prefs.server);
  const [showing, setShowing] = useState<Showing | null>(null);
  const [mood, setMood] = useState<Mood>("blase");
  const [sheet, setSheet] = useState<"" | "settings" | "install">("");
  const jet = useRef<JetableHandle>(null);

  // L'état de scène vit dans une référence : les écouteurs sont posés une fois et lisent toujours la valeur du moment.
  const stage = useRef({
    showing: null as Showing | null,
    lastShownAt: 0,
    filmsFull: false,
    captures: -1,
    waiting: 0,
    waitN: 0,
    pending: null as Quip | null,
    pendingTimer: 0,
    offered: false,
    coachTimer: 0,
  });

  const env = useCallback((): QuipEnv => {
    const g = progress.get();
    return {
      now: Date.now(),
      hour: new Date().getHours(),
      said: g.quips,
      rnd: Math.random,
      newcomer: g.prologue !== "done" && !g.quips.bonjour,
      firstSession: g.sessions <= 1,
      filmsFull: stage.current.filmsFull,
    };
  }, []);

  const close = useCallback(() => {
    const s = stage.current;
    if (!s.showing) return;
    s.showing = null;
    s.lastShownAt = Date.now();
    setShowing(null);
    setMood("blase");
  }, []);

  /** Met une réplique à l'écran. `force` passe outre les règles de politesse (attente, guidage). */
  const show = useCallback((next: Showing, force = false): boolean => {
    const s = stage.current;
    if (!prefs.get().jetable) return false;
    const now = Date.now();
    if (!force && !mayShow(next.quip, s.showing?.quip ?? null, s.lastShownAt, now)) return false;
    s.showing = next;
    s.lastShownAt = now;
    setShowing(next);
    setMood(next.quip.line.mood ?? "neutre");
    progress.set((g) => ({ quips: remember(g.quips, next.quip, now), lastQuipAt: now }));
    audio.play(next.quip.priority === 2 ? "wake" : "pop");
    jet.current?.hop();
    return true;
  }, []);

  /** La bulle s'est fermée d'elle-même : on enchaîne si une suite était prévue. */
  const done = useCallback(() => {
    const then = stage.current.showing?.then;
    close();
    if (then) window.setTimeout(then, 500);
  }, [close]);

  const offerInstall = useCallback(() => {
    const s = stage.current;
    if (s.offered) return;
    const way = installWay();
    const g = progress.get();
    if (!shouldOffer(g, way, Date.now())) return;
    s.offered = true;
    show(
      {
        quip: quipOf("install", INSTALL.offer, 1),
        actions: [
          {
            label: way === "prompt" ? INSTALL.go : INSTALL.how,
            primary: true,
            run: () => {
              close();
              setSheet("install");
            },
          },
          {
            label: INSTALL.later,
            run: () => {
              snoozeInstall();
              close();
            },
          },
        ],
      },
      true,
    );
  }, [close, show]);

  // --- La première capture, guidée ---------------------------------------------
  const coach = useCallback(() => {
    const s = stage.current;
    const g = progress.get();
    if (g.firstCapture || s.captures !== 0 || !prefs.get().jetable) return;
    // Une fenêtre est ouverte, ou une révélation est en cours : ce n'est pas le moment.
    if (document.querySelector(`${HOOKS.sheet}, ${HOOKS.stage}`)) return;
    const stop: Action = {
      label: COACH.skip,
      run: () => {
        progress.set({ firstCapture: true });
        close();
      },
    };
    const cur = s.showing?.quip.family;
    const shoot = document.querySelector(HOOKS.shoot);
    const drop = document.querySelector(HOOKS.drop);
    if (drop) {
      if (cur === "coach.bouton") close();
      if (!g.seen.includes("coach.viser") && cur !== "coach.viser") {
        if (show({ quip: quipOf("coach.viser", COACH.viser, 2), sticky: true, ring: HOOKS.drop, actions: [stop] }, true)) markSeen("coach.viser");
      }
      return;
    }
    if (cur === "coach.viser") close();
    if (shoot && shoot.getAttribute("aria-current") !== "page" && !g.seen.includes("coach.bouton") && cur !== "coach.bouton") {
      if (show({ quip: quipOf("coach.bouton", COACH.bouton, 2), sticky: true, ring: HOOKS.shoot, actions: [stop] }, true)) markSeen("coach.bouton");
    }
  }, [close, show]);

  useEffect(() => {
    const s = stage.current;
    const stopWaiting = () => {
      window.clearInterval(s.waiting);
      s.waiting = 0;
    };
    const flushCapture = (delay: number) => {
      window.clearTimeout(s.pendingTimer);
      s.pendingTimer = window.setTimeout(() => {
        const quip = s.pending;
        s.pending = null;
        if (!quip) return;
        const first = quip.family === "premiere";
        show(
          {
            quip,
            then: first
              ? () => {
                  progress.set({ firstCapture: true });
                  show({ quip: quipOf("coach.fini", COACH.fini, 1), then: offerInstall }, true);
                }
              : offerInstall,
          },
          true,
        );
      }, delay);
    };

    const handle = (e: FeelEvent) => {
      switch (e.type) {
        case "ui":
          if (e.open === "settings" || e.open === "install") setSheet(e.open);
          return;
        case "say":
          show({ quip: { id: "say#0", family: "say", line: { text: e.text, mood: e.mood as Mood | undefined }, priority: e.priority ?? 1 } }, (e.priority ?? 1) >= 1);
          return;
        case "state":
          s.filmsFull = e.member.films >= FILM_MAX;
          s.captures = e.member.captures;
          if (e.member.captures > 0 && !progress.get().firstCapture) progress.set({ firstCapture: true });
          break;
        case "capture.start":
          // Le développement prend quelques secondes : il meuble.
          stopWaiting();
          s.waitN = Math.floor(Math.random() * 5);
          s.waiting = window.setInterval(
            () => {
              show({ quip: quipOf("attente", waitingLine(s.waitN++), 1), sticky: true }, true);
            },
            5200,
          );
          window.setTimeout(() => s.waiting && show({ quip: quipOf("attente", waitingLine(s.waitN++), 1), sticky: true }, true), 1300);
          return;
        case "capture.ok": {
          stopWaiting();
          if (s.showing?.quip.family === "attente" || s.showing?.quip.family.startsWith("coach.")) close();
          s.pending = decide(e, env());
          // Si une révélation animée garde le suspense, il attend qu'elle soit finie pour donner la rareté.
          window.setTimeout(() => {
            const reveal = document.querySelector(HOOKS.stage);
            if (reveal && reveal.getAttribute("data-stage") !== "revealed") {
              window.clearTimeout(s.pendingTimer);
              s.pendingTimer = window.setTimeout(() => (s.pending = null), 45_000);
            } else flushCapture(900);
          }, 300);
          return;
        }
        case "reveal":
          if (e.stage === "revealed" && s.pending) flushCapture(1100);
          return;
        case "capture.fail":
          stopWaiting();
          if (s.showing?.quip.family === "attente") close();
          break;
        case "photo":
          if (!progress.get().firstCapture && s.captures === 0 && markSeen("coach.remplir")) {
            show({ quip: quipOf("coach.remplir", COACH.remplir, 2) }, true);
          }
          return;
        case "nav":
        case "sheet":
          window.setTimeout(coach, 350);
          return;
      }
      const quip = decide(e, env());
      if (quip) show({ quip }, quip.priority === 2);
      if (e.type === "state") window.setTimeout(coach, 600);
    };

    const off = on("*", handle);
    // Il se charge après l'application : ce qu'elle a déjà dit (qui joue, où en est le groupe), il le relit.
    const past = history();
    const lastOf = <T extends FeelEvent["type"]>(type: T) => {
      for (let i = past.length - 1; i >= 0; i--) if (past[i].e.type === type) return past[i].e as Extract<FeelEvent, { type: T }>;
      return null;
    };
    const state = lastOf("state");
    if (state) {
      s.filmsFull = state.member.films >= FILM_MAX;
      s.captures = state.member.captures;
      if (state.member.captures > 0 && !progress.get().firstCapture) progress.set({ firstCapture: true });
    }
    // Le guidage regarde l'écran de temps en temps : l'application peut changer d'écran sans prévenir.
    s.coachTimer = window.setInterval(coach, 900);
    // Il était déjà là quand le joueur est arrivé : un mot de bienvenue, une fois de temps en temps.
    const hello = window.setTimeout(() => {
      const quip = decide(lastOf("boot") ?? { type: "boot", who: "user" }, env());
      if (quip) show({ quip });
    }, 2600);
    return () => {
      off();
      stopWaiting();
      window.clearInterval(s.coachTimer);
      window.clearTimeout(s.pendingTimer);
      window.clearTimeout(hello);
    };
  }, [close, coach, env, offerInstall, show]);

  // Commentaires coupés : il se tait tout de suite.
  useEffect(() => {
    if (!p.jetable) close();
  }, [p.jetable, close]);

  const poke = () => {
    haptic("tap");
    const quip = pick("touche", DIVERS.touche, env(), 1);
    if (quip && !stage.current.showing) show({ quip }, true);
    setSheet("settings");
  };

  if (hidden) return null;
  const speaking = !!showing;
  // Commentaires coupés : il reste là, muet et vexé. C'est aussi par lui qu'on rouvre les réglages.
  const muted = !p.jetable;
  return (
    <Boundary>
      <div className={`jd${speaking ? " is-out" : ""}${muted ? " is-muted" : ""}`} data-mood={mood}>
        {showing && <Bubble key={showing.quip.id + showing.quip.line.text} showing={showing} onClose={showing.sticky || showing.actions?.length ? close : done} onSyllable={() => jet.current?.syllable()} />}
        <HapticZone className="jd-zone">
          <button type="button" className="jd-peek" data-sound="wake" onClick={poke} aria-label={`Jetable. ${REGLAGES.subtitle}`}>
            <Jetable ref={jet} mood={speaking ? mood : muted ? "dort" : "blase"} size={78} sticker follow={speaking} simple label="" />
          </button>
        </HapticZone>
      </div>
      {showing?.ring && !sheet && <Ring selector={showing.ring} />}
      {sheet === "settings" && (
        <FeelSheet label={REGLAGES.title} onClose={() => setSheet("")}>
          <div className="feel-sheet-head feel-scope">
            <Jetable mood="neutre" size={76} sticker follow={false} simple label="" />
            <div>
              <h2 className="feel-sheet-title">{REGLAGES.title}</h2>
              <p className="feel-label feel-sheet-sub">{REGLAGES.subtitle}</p>
            </div>
          </div>
          <SettingsPanel onLeave={() => setSheet("")} />
        </FeelSheet>
      )}
      {sheet === "install" && <InstallSheet onClose={() => setSheet("")} />}
    </Boundary>
  );
}
