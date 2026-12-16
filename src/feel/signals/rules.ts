/**
 * Les règles qui traduisent « ce qui vient de se passer à l'écran » en son et en vibration.
 * Tout est pur (pas de DOM, pas d'audio) : ces fonctions se testent avec `node --test`.
 *
 * Le principe : le module n'ajoute rien dans les composants des autres. Il reconnaît
 * les classes de l'application (`.btn`, `.tabs`, `.tcard`, `.chip`…) et réagit.
 * Pour décider à la main, un composant peut poser :
 *   data-sound="shutter"   joue ce son-là au clic
 *   data-sound="none"      ne joue rien
 *   data-haptic="press"    choisit la vibration
 *   data-feel="off"        sur un conteneur : le module ne touche à rien dedans
 */
import type { HapticId } from "../haptics.ts";
import type { SoundId, SoundOpts } from "../audio/sounds.ts";

export interface Cue {
  sound?: SoundId;
  opts?: SoundOpts;
  haptic?: HapticId;
}

/** Ce qu'on sait de l'élément cliqué, sans avoir besoin du DOM. */
export interface Clicked {
  tag: string;
  classes: string[];
  /** type d'un <input> ou d'un <button>. */
  type?: string;
  checked?: boolean;
  /** tabindex="-1" : décoratif, pas cliquable. */
  inert?: boolean;
  /** Dans la barre d'onglets : position de l'onglet. */
  tab?: number;
  /** L'onglet est déjà celui affiché. */
  current?: boolean;
  dataSound?: string | null;
  dataHaptic?: string | null;
  /** Dans une zone qui gère ses propres sons. */
  off?: boolean;
}

const has = (el: Clicked, c: string) => el.classes.includes(c);

/** Le son et la vibration d'un clic. `null` : silence. */
export function cueForClick(el: Clicked, known: (id: string) => boolean = () => true): Cue | null {
  if (el.off) return null;
  const haptic = el.dataHaptic && el.dataHaptic !== "none" ? (el.dataHaptic as HapticId) : undefined;
  if (el.dataSound === "none") return haptic ? { haptic } : null;
  if (el.dataSound && known(el.dataSound)) return { sound: el.dataSound as SoundId, haptic: haptic ?? "tap" };
  const cue = byClass(el);
  if (!cue) return null;
  if (el.dataHaptic === "none") return { sound: cue.sound, opts: cue.opts };
  return haptic ? { ...cue, haptic } : cue;
}

function byClass(el: Clicked): Cue | null {
  if (el.tab !== undefined) {
    if (has(el, "shoot")) return { sound: "nav.shoot", haptic: "press" };
    if (el.current) return { sound: "tick", haptic: "tick" };
    return { sound: "nav", opts: { index: el.tab }, haptic: "tap" };
  }
  // La fermeture d'une fiche a son propre son, joué quand la fiche disparaît vraiment.
  if (has(el, "sheet-close") || has(el, "sheet-bg")) return null;
  // Les cartes : le son dépend de ce que le clic a fait (ouvrir ou cocher). Décidé après coup.
  if (has(el, "tcard")) return null;
  if (el.tag === "input") {
    if (el.type === "checkbox" || el.type === "radio") return { sound: el.checked ? "toggle.on" : "toggle.off", haptic: "select" };
    if (el.type === "file") return { sound: "tap.primary", haptic: "press" };
    if (el.type === "submit" || el.type === "button") return { sound: "tap", haptic: "tap" };
    if (el.type === "range") return null;
    return null;
  }
  if (el.tag === "select" || el.tag === "textarea" || el.tag === "label") return null;
  // La zone qui ouvre l'appareil photo.
  if (has(el, "drop")) return { sound: "tap.primary", haptic: "press" };
  if (has(el, "chip")) return { sound: "select", haptic: "select" };
  if (has(el, "btn")) {
    if (has(el, "ghost") || has(el, "small")) return { sound: "tap.soft", haptic: "soft" };
    if (has(el, "dark")) return { sound: "tap", haptic: "tap" };
    return { sound: "tap.primary", haptic: "press" };
  }
  if (has(el, "item") && el.tag === "button") return { sound: "tap.soft", haptic: "soft" };
  if (el.tag === "summary") return { sound: "tap.soft", haptic: "soft" };
  if (el.tag === "a") return { sound: "tap.soft", haptic: "soft" };
  if (el.tag === "button") return el.inert ? null : { sound: "tap", haptic: "tap" };
  return null;
}

/** Une carte cliquée : cochée, décochée, ou simplement ouverte. */
export function cueForCard(wasSelected: boolean, isSelected: boolean): Cue {
  if (!wasSelected && isSelected) return { sound: "select", haptic: "select" };
  if (wasSelected && !isSelected) return { sound: "deselect", haptic: "soft" };
  return { sound: "card.pick", haptic: "tap" };
}

/**
 * Une ligne du journal de combat (texte écrit par `simulateBattle` dans lib/game.ts).
 * On lit la phrase pour choisir le bruitage : pas besoin de modifier le combat.
 */
export function cueForBattleLine(text: string): Cue {
  const t = text.toLowerCase();
  if (t.includes("k.o.")) return { sound: "ko", haptic: "heavy" };
  if (t.includes("passe son tour")) return { sound: "stun", haptic: "soft" };
  if (t.includes("coup critique") || t.includes("super efficace")) return { sound: "crit", haptic: "crit" };
  if (t.includes("l'étourdit")) return { sound: "stun", haptic: "hit" };
  if (t.includes("l'attaque de son équipe")) return { sound: "boost", haptic: "soft" };
  if (t.includes("la défense de son équipe")) return { sound: "shield", haptic: "soft" };
  if (t.includes("récupère") && !t.includes("−")) return { sound: "heal", haptic: "soft" };
  if (t.includes("toute l'équipe adverse")) return { sound: "hit", opts: { pitch: 0.8, vol: 1.15 }, haptic: "crit" };
  if (t.includes("−")) {
    // Plus le coup est gros, plus il sonne grave et fort.
    const m = /−(\d+)/.exec(t);
    const dmg = m ? Number(m[1]) : 20;
    const k = Math.max(0, Math.min(1, dmg / 120));
    return { sound: "hit", opts: { pitch: 1.15 - k * 0.35, vol: 0.8 + k * 0.4 }, haptic: "hit" };
  }
  return { sound: "tick", haptic: "tick" };
}

export interface PillRead {
  kind: "coins" | "films";
  value: number;
  max?: number;
}

/**
 * Lit une pastille de l'en-tête. Deux écritures connues :
 *  - le texte : « 120 jetons », « 3/5 photos » ;
 *  - l'étiquette pour lecteurs d'écran, quand la pastille n'affiche qu'une icône et un chiffre :
 *    « 120 jetons. Ouvrir la progression », « Pellicule : 3 photos sur 5. Prendre une photo ».
 */
export function readPill(text: string, label = ""): PillRead | null {
  const clean = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  const l = clean(label);
  if (l) {
    let m = /^(\d[\d ]*) jetons?\b/.exec(l);
    if (m) return { kind: "coins", value: Number(m[1].replace(/ /g, "")) };
    m = /(\d+) photos? sur (\d+)/.exec(l);
    if (m) return { kind: "films", value: Number(m[1]), max: Number(m[2]) };
  }
  const t = clean(text);
  let m = /^(\d[\d ]*) jetons?$/.exec(t);
  if (m) return { kind: "coins", value: Number(m[1].replace(/ /g, "")) };
  m = /^(\d+) ?\/ ?(\d+) photos?$/.exec(t);
  if (m) return { kind: "films", value: Number(m[1]), max: Number(m[2]) };
  return null;
}

/** Le son d'un gain ou d'une dépense de jetons. */
export function cueForCoins(delta: number): Cue | null {
  if (!delta) return null;
  if (delta >= 25) return { sound: "coins", haptic: "coin" };
  if (delta > 0) return { sound: "coin", haptic: "tick" };
  return { sound: "tick", haptic: "tick" };
}

/** Sens du déplacement entre deux onglets : -1 vers la gauche, 1 vers la droite. */
export function navDirection(from: number, to: number): -1 | 0 | 1 {
  if (from < 0 || to < 0 || from === to) return 0;
  return to > from ? 1 : -1;
}

/** Un message d'erreur de l'app parle-t-il de pellicule ? (pour la réplique de Jetable) */
export function isFilmError(message: string): boolean {
  return /pellicule|plus de photo|limite du jour/i.test(message);
}
