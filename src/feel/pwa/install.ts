/**
 * Installer le jeu sur l'écran d'accueil : ce que ce navigateur permet, et par quel chemin.
 *
 * Android (Chrome, Edge, Samsung Internet) : le navigateur nous confie un événement
 * `beforeinstallprompt`, qu'on garde pour ouvrir sa fenêtre d'installation au bon moment.
 * iPhone : aucune API. On explique le geste (il a changé avec iOS 26).
 * Navigateur intégré d'une autre appli (Instagram, TikTok…) : installation impossible, on le dit.
 */
import { isIOS } from "../haptics.ts";
import { progress } from "../settings.ts";

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallWay =
  /** Déjà lancé depuis l'écran d'accueil. */
  | "installed"
  /** Le navigateur a une fenêtre d'installation prête. */
  | "prompt"
  | "ios26"
  | "ios"
  | "in-app"
  /** Android sans fenêtre prête (Firefox, ou Chrome qui n'a pas encore décidé) : passer par le menu. */
  | "menu"
  | "desktop";

let deferred: InstallPromptEvent | null = null;
let armed = false;
const subs = new Set<() => void>();
const tell = () => subs.forEach((fn) => fn());

/** À appeler le plus tôt possible : l'événement d'installation n'est envoyé qu'une fois. */
export function armInstall(): void {
  if (armed || typeof window === "undefined") return;
  armed = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    // On garde la main : pas de bandeau automatique du navigateur au milieu d'une capture.
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    progress.set({ installed: true });
    tell();
  });
}

export function onInstallChange(fn: () => void): () => void {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || !!window.matchMedia?.("(display-mode: standalone)").matches;
}

/** Navigateur intégré d'une autre application : il ne sait pas installer, ni parfois ouvrir l'appareil photo. */
export function isInAppBrowser(ua: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Line\/|Snapchat|TikTok|musical_ly|BytedanceWebview|Twitter|LinkedInApp|Pinterest|MicroMessenger|; wv\)/i.test(ua);
}

/** Version majeure d'iOS, ou 0 si inconnue. */
export function iosMajor(ua: string): number {
  const m = /(?:iPhone|CPU) OS (\d+)[_.]/.exec(ua) ?? /Version\/(\d+)[.\d]* (?:Mobile\/\S+ )?Safari/.exec(ua);
  return m ? Number(m[1]) : 0;
}

/** Pur : décide du chemin d'installation à partir de ce qu'on sait du navigateur. */
export function wayFor(env: { ua: string; touchPoints: number; standalone: boolean; hasPrompt: boolean }): InstallWay {
  if (env.standalone) return "installed";
  if (env.hasPrompt) return "prompt";
  if (isInAppBrowser(env.ua)) return "in-app";
  if (isIOS(env.ua, env.touchPoints)) return iosMajor(env.ua) >= 26 ? "ios26" : "ios";
  if (/Android/i.test(env.ua)) return "menu";
  return "desktop";
}

export function installWay(): InstallWay {
  if (typeof window === "undefined") return "desktop";
  return wayFor({ ua: navigator.userAgent, touchPoints: navigator.maxTouchPoints, standalone: isStandalone(), hasPrompt: !!deferred });
}

/** Ouvre la fenêtre d'installation du navigateur. À appeler pendant un geste du joueur. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const e = deferred;
  if (!e) return "unavailable";
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    // Un événement ne sert qu'une fois.
    deferred = null;
    tell();
    if (outcome === "accepted") progress.set({ installed: true });
    return outcome;
  } catch {
    return "unavailable";
  }
}

const DAY = 24 * 60 * 60 * 1000;

/** Vrai si c'est un bon moment pour proposer l'installation (pur). */
export function shouldOffer(p: { installed: boolean; installSnooze: number; sessions: number; firstCapture: boolean }, way: InstallWay, now: number): boolean {
  if (way === "installed" || way === "desktop" || way === "in-app") return false;
  if (p.installed || now < p.installSnooze) return false;
  // Pas à la première minute : après une première carte, ou à la deuxième visite.
  return p.firstCapture || p.sessions >= 2;
}

/** « Plus tard » : on n'en reparle pas avant une semaine. */
export function snoozeInstall(now = Date.now()): void {
  progress.set({ installSnooze: now + 7 * DAY });
}
