/**
 * Le chef d'orchestre : il écoute les événements du jeu et décide du son, de la vibration
 * et de l'effet visuel. C'est le seul endroit où « ce qui se passe » rencontre « ce qu'on ressent ».
 */
import { audio } from "../audio/engine.ts";
import { on, emit } from "../bus.ts";
import { haptic, hapticReveal } from "../haptics.ts";
import { burstFrom, flash } from "../motion/fx.ts";
import { fire, semantic } from "./cues.ts";

/** Résultat du dernier combat lancé, en attendant que son déroulé se termine à l'écran. */
let pendingBattle: { won: boolean; at: number } | null = null;

function later(ms: number, fn: () => void): void {
  window.setTimeout(fn, ms);
}

export function installDirector(): () => void {
  if (typeof window === "undefined") return () => {};
  const offs = [
    // La photo arrive dans la page : clic-clac, flash.
    on("photo", () => {
      semantic();
      fire({ sound: "shutter", haptic: "shutter" });
      flash(0.85);
    }),

    // La carte part au développement : la pellicule avance d'une pose.
    on("capture.start", () => {
      semantic();
      fire({ sound: "film.wind", haptic: "press" });
      later(520, () => audio.play("flash.charge"));
    }),

    on("capture.ok", ({ card }) => {
      semantic();
      // On laisse à l'écran le temps d'afficher la carte, puis on regarde qui s'occupe de la révélation.
      later(140, () => {
        // Le module cartes a sa propre révélation animée (elle garde le suspense) : on ne dit rien.
        if (document.querySelector("[data-stage]")) return;
        semantic();
        audio.play("reveal.final", { rank: card.rank });
        hapticReveal(card.rank);
        const target = document.querySelector(".reveal .tcard") ?? document.querySelector(".reveal");
        if (target && card.rank >= 1) burstFrom(target, { rank: card.rank });
        if (card.rank >= 3) flash(0.35 + card.rank * 0.1);
      });
    }),

    on("capture.fail", ({ reason }) => {
      semantic();
      if (reason === "film") fire({ sound: "film.empty", haptic: "warning" });
      else if (reason === "refus") fire({ sound: "fail", haptic: "warning" });
      else fire({ sound: "error", haptic: "error" });
    }),

    on("daily.ok", () => {
      semantic();
      fire({ sound: "coins", haptic: "coin" });
    }),

    on("battle.ok", ({ won }) => {
      pendingBattle = { won, at: Date.now() };
    }),

    // Le déroulé du combat est fini à l'écran : c'est maintenant qu'on fête (ou pas).
    on("battle.end", (e) => {
      const fresh = pendingBattle && Date.now() - pendingBattle.at < 5 * 60_000 ? pendingBattle : null;
      pendingBattle = null;
      if (e.won !== null) return;
      semantic();
      if (!fresh) return void fire({ sound: "judge", haptic: "tap" });
      emit({ type: "battle.end", won: fresh.won });
      if (fresh.won) {
        fire({ sound: "victory", haptic: "win" });
        const vs = document.querySelector(".arena .vs");
        if (vs) burstFrom(vs, { rank: 3, up: true });
      } else fire({ sound: "defeat", haptic: "lose" });
    }),

    on("trade", ({ action }) => {
      semantic();
      if (action === "accept") fire({ sound: "trade", haptic: "success" });
      else if (action === "propose") fire({ sound: "success", haptic: "success" });
      else fire({ sound: "tap.soft", haptic: "soft" });
    }),

    on("card", ({ action }) => {
      semantic();
      if (action === "train") fire({ sound: "xp", haptic: "success" });
      else if (action === "delete") fire({ sound: "delete", haptic: "heavy" });
      else if (action === "rename") fire({ sound: "success", haptic: "success" });
      else fire({ sound: "tick", haptic: "tick" });
    }),

    on("auth", ({ action, ok }) => {
      if (!ok || action === "logout") return;
      semantic();
      fire({ sound: "success", haptic: "success" });
    }),

    on("group", () => {
      semantic();
      fire({ sound: "levelup", haptic: "success" });
    }),

    on("net", ({ online }) => {
      fire(online ? { sound: "notify" } : { sound: "denied", haptic: "warning" });
    }),
  ];
  return () => offs.forEach((off) => off());
}

/** Vibration courte pour un appui (exposée pour les composants du module). */
export const press = () => haptic("press");
