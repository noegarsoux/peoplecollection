/**
 * La bibliothèque de sons du jeu. Chaque son est une petite recette de synthèse.
 *
 * Palette : un appareil photo jetable (clics, ressorts, condensateur du flash, molette),
 * du carton (cartes), et des notes en do mineur pour tout ce qui chante.
 * La gamme des révélations est la même que celle de `src/cards/sound.ts`,
 * pour que les deux modules sonnent ensemble.
 */
import { type Out, click, noise, ping, semi, thump, tone } from "./synth.ts";

export type Bus = "ui" | "fx" | "voice";

export interface SoundOpts {
  /** Rang de rareté, de 0 (commune) à 5 (mythique). */
  rank?: number;
  /** Position (onglet, élément de liste) : choisit la note. */
  index?: number;
  /** De -1 (gauche) à 1 (droite). */
  pan?: number;
  /** Multiplicateur de hauteur. */
  pitch?: number;
  /** Multiplicateur de volume. */
  vol?: number;
}

type Recipe = (o: Out, t: number, p: SoundOpts) => void;

export interface SoundDef {
  /** Nom lisible, affiché dans le labo. */
  label: string;
  family: Family;
  /** Quand ce son se joue. */
  use: string;
  bus: Bus;
  /** Écart minimal entre deux déclenchements, en ms. */
  gap?: number;
  /** Variation de hauteur aléatoire (0.03 = 3 %), pour éviter l'effet mitraillette. */
  jitter?: number;
  make: Recipe;
}

export type Family = "Interface" | "Appareil photo" | "Cartes" | "Révélation" | "Récompenses" | "Combat" | "Jetable";

// Do mineur. Les notes des onglets et des mélodies viennent d'ici.
const C4 = 261.63, Eb4 = 311.13, G4 = 392.0, Bb4 = 466.16;
const C5 = 523.25, D5 = 587.33, Eb5 = 622.25, F5 = 698.46, G5 = 783.99, Bb5 = 932.33;
const C6 = 1046.5, D6 = 1174.66, G6 = 1567.98;
const PENTA = [C5, Eb5, F5, G5, Bb5, C6];

/** Une note par palier de rareté (identique à src/cards/sound.ts). */
export const RARITY_SCALE = [C4, Eb4, G4, Bb4, D5, G5];
const rk = (p: SoundOpts) => Math.max(0, Math.min(5, Math.round(p.rank ?? 0)));

/** Le double clic de l'obturateur, réutilisé par plusieurs sons. */
function shutterClicks(o: Out, t: number, k = 1): void {
  click(o, t, 0.3 * k, 2200, 0.012);
  tone(o, { t, f: 220, f1: 140, dur: 0.035, gain: 0.13 * k, a: 0.001 });
  ping(o, { t, f: 2100, partials: [1, 1.62, 2.41], dur: 0.05, gain: 0.045 * k });
  click(o, t + 0.055, 0.18 * k, 3200, 0.01);
  ping(o, { t: t + 0.06, f: 3400, partials: [1], dur: 0.09, gain: 0.018 * k });
}

/** Le « pof » du flash au xénon. */
function flashPop(o: Out, t: number, k = 1): void {
  noise(o, { t, dur: 0.03, gain: 0.3 * k, a: 0.0005, type: "highpass", f: 1200 });
  noise(o, { t, dur: 0.12, gain: 0.2 * k, a: 0.001, type: "lowpass", f: 2400, f1: 300, q: 0.5 });
  thump(o, t, 0.22 * k, 120, 50, 0.1);
  ping(o, { t: t + 0.01, f: 7200, partials: [1, 1.31], dur: 0.18, gain: 0.016 * k, wet: 0.2 });
}

/** Quelques étincelles dans l'aigu. */
function sparkle(o: Out, t: number, count: number, span: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    ping(o, { t: t + o.rnd() * span, f: 2400 + o.rnd() * 3200, partials: [1, 2.4], dur: 0.07 + o.rnd() * 0.08, gain, wet: 0.35, pan: o.rnd() * 1.4 - 0.7 });
  }
}

function coin(o: Out, t: number, k = 1, shift = 0): void {
  const m = semi(shift);
  tone(o, { t, f: 987.77 * m, dur: 0.08, gain: 0.11 * k, type: "triangle", a: 0.001 });
  tone(o, { t: t + 0.07, f: 1318.51 * m, dur: 0.3, gain: 0.12 * k, type: "triangle", a: 0.001, wet: 0.12 });
  tone(o, { t: t + 0.07, f: 2637.02 * m, dur: 0.12, gain: 0.03 * k, a: 0.001 });
}

function hit(o: Out, t: number, k = 1): void {
  thump(o, t, 0.34 * k, 170, 48, 0.13);
  noise(o, { t, dur: 0.05, gain: 0.16 * k, type: "bandpass", f: 1200, q: 0.6, a: 0.0005 });
}

export const SOUNDS = {
  // --- Interface -----------------------------------------------------------
  tap: {
    label: "Tap", family: "Interface", use: "N'importe quel bouton.", bus: "ui", gap: 35, jitter: 0.04,
    make: (o, t) => {
      tone(o, { t, f: 620, f1: 420, dur: 0.05, gain: 0.16, a: 0.001 });
      click(o, t, 0.05, 3200, 0.006);
    },
  },
  "tap.soft": {
    label: "Tap discret", family: "Interface", use: "Boutons secondaires, liens.", bus: "ui", gap: 35, jitter: 0.04,
    make: (o, t) => {
      tone(o, { t, f: 440, f1: 330, dur: 0.045, gain: 0.1, a: 0.001 });
      click(o, t, 0.025, 3000, 0.005);
    },
  },
  "tap.primary": {
    label: "Tap principal", family: "Interface", use: "Le bouton rouge qui fait avancer.", bus: "ui", gap: 50, jitter: 0.02,
    make: (o, t) => {
      tone(o, { t, f: 480, f1: 760, dur: 0.07, gain: 0.16, type: "triangle", a: 0.001 });
      tone(o, { t, f: 160, f1: 110, dur: 0.05, gain: 0.1, a: 0.001 });
      click(o, t, 0.06, 2800, 0.007);
    },
  },
  "toggle.on": {
    label: "Activé", family: "Interface", use: "Case cochée, filtre choisi.", bus: "ui", gap: 40,
    make: (o, t) => {
      tone(o, { t, f: G5, dur: 0.045, gain: 0.1, type: "triangle", a: 0.001 });
      tone(o, { t: t + 0.045, f: C6, dur: 0.07, gain: 0.1, type: "triangle", a: 0.001 });
    },
  },
  "toggle.off": {
    label: "Désactivé", family: "Interface", use: "Case décochée.", bus: "ui", gap: 40,
    make: (o, t) => {
      tone(o, { t, f: C6, dur: 0.045, gain: 0.09, type: "triangle", a: 0.001 });
      tone(o, { t: t + 0.045, f: G5, dur: 0.07, gain: 0.08, type: "triangle", a: 0.001 });
    },
  },
  nav: {
    label: "Onglet", family: "Interface", use: "Changement d'onglet. Chaque onglet a sa note.", bus: "ui", gap: 60,
    make: (o, t, p) => {
      noise(o, { t, dur: 0.07, gain: 0.05, type: "bandpass", f: 900, f1: 2400, q: 0.9 });
      tone(o, { t: t + 0.01, f: PENTA[(p.index ?? 0) % PENTA.length], dur: 0.11, gain: 0.12, type: "triangle", a: 0.002 });
    },
  },
  "nav.shoot": {
    label: "Onglet Photo", family: "Interface", use: "Le gros bouton rouge de la barre d'onglets.", bus: "ui", gap: 80,
    make: (o, t) => {
      click(o, t, 0.12, 1800, 0.01);
      tone(o, { t, f: G4, f1: G5, dur: 0.09, gain: 0.12, type: "triangle", a: 0.002 });
      ping(o, { t: t + 0.07, f: G6, partials: [1], dur: 0.12, gain: 0.05, wet: 0.15 });
    },
  },
  "sheet.open": {
    label: "Fenêtre qui monte", family: "Interface", use: "Ouverture d'une fiche.", bus: "ui", gap: 120,
    make: (o, t) => {
      noise(o, { t, dur: 0.16, gain: 0.11, type: "bandpass", f: 500, f1: 2600, q: 0.9, a: 0.02 });
      tone(o, { t, f: 220, f1: 330, dur: 0.12, gain: 0.07 });
    },
  },
  "sheet.close": {
    label: "Fenêtre qui descend", family: "Interface", use: "Fermeture d'une fiche.", bus: "ui", gap: 120,
    make: (o, t) => {
      noise(o, { t, dur: 0.14, gain: 0.09, type: "bandpass", f: 2400, f1: 450, q: 0.9, a: 0.01 });
      tone(o, { t, f: 330, f1: 200, dur: 0.1, gain: 0.06 });
    },
  },
  select: {
    label: "Sélection", family: "Interface", use: "Carte ajoutée à une équipe ou à un échange.", bus: "ui", gap: 40, jitter: 0.02,
    make: (o, t) => {
      click(o, t, 0.06, 3000, 0.006);
      ping(o, { t, f: G5, partials: [1, 2], dur: 0.1, gain: 0.1 });
    },
  },
  deselect: {
    label: "Désélection", family: "Interface", use: "Carte retirée.", bus: "ui", gap: 40,
    make: (o, t) => ping(o, { t, f: Eb5, partials: [1, 2], dur: 0.08, gain: 0.08 }),
  },
  denied: {
    label: "Refus", family: "Interface", use: "Action impossible.", bus: "ui", gap: 150,
    make: (o, t) => {
      tone(o, { t, f: 110, f1: 90, dur: 0.07, gain: 0.14, type: "square", lp: 420, a: 0.001 });
      click(o, t, 0.06, 700, 0.012, "lowpass");
    },
  },
  error: {
    label: "Erreur", family: "Interface", use: "Message d'erreur.", bus: "ui", gap: 400,
    make: (o, t) => {
      tone(o, { t, f: 196, dur: 0.09, gain: 0.085, type: "sawtooth", lp: 700, a: 0.002 });
      tone(o, { t: t + 0.11, f: 185, dur: 0.13, gain: 0.085, type: "sawtooth", lp: 700, a: 0.002 });
    },
  },
  success: {
    label: "Réussite", family: "Interface", use: "Action confirmée.", bus: "ui", gap: 300,
    make: (o, t) => {
      [C5, G5, C6].forEach((f, i) => tone(o, { t: t + i * 0.06, f, dur: 0.14, gain: 0.09, type: "triangle", a: 0.002, wet: 0.2 }));
    },
  },
  notify: {
    label: "Info", family: "Interface", use: "Message neutre.", bus: "ui", gap: 300,
    make: (o, t) => {
      tone(o, { t, f: G5, dur: 0.09, gain: 0.09, wet: 0.15 });
      tone(o, { t: t + 0.09, f: Bb5, dur: 0.15, gain: 0.08, wet: 0.15 });
    },
  },
  pop: {
    label: "Bulle", family: "Interface", use: "Une bulle ou une étiquette apparaît.", bus: "ui", gap: 60, jitter: 0.05,
    make: (o, t) => {
      tone(o, { t, f: 300, f1: 620, dur: 0.06, gain: 0.12, a: 0.001 });
      click(o, t + 0.05, 0.03, 3500, 0.004);
    },
  },
  swipe: {
    label: "Glissé", family: "Interface", use: "Changement d'écran.", bus: "ui", gap: 80,
    make: (o, t) => noise(o, { t, dur: 0.1, gain: 0.13, type: "bandpass", f: 1200, f1: 2600, q: 0.8, a: 0.012 }),
  },
  tick: {
    label: "Tic", family: "Interface", use: "Compteur, molette, liste.", bus: "ui", gap: 18, jitter: 0.06,
    make: (o, t) => click(o, t, 0.11, 3500, 0.004),
  },
  delete: {
    label: "Froissé", family: "Interface", use: "Carte supprimée.", bus: "ui", gap: 400,
    make: (o, t) => {
      for (let i = 0; i < 7; i++) {
        noise(o, { t: t + i * 0.04 + o.rnd() * 0.015, dur: 0.035, gain: 0.065, type: "bandpass", f: 4200 - i * 420 + o.rnd() * 300, q: 1.4 });
      }
      thump(o, t + 0.3, 0.14, 120, 50, 0.09);
    },
  },

  // --- Appareil photo ------------------------------------------------------
  shutter: {
    label: "Obturateur", family: "Appareil photo", use: "La photo est prise.", bus: "fx", gap: 120,
    make: (o, t) => shutterClicks(o, t),
  },
  "flash.charge": {
    label: "Flash qui charge", family: "Appareil photo", use: "Le sifflement du condensateur avant le flash.", bus: "fx", gap: 500,
    make: (o, t) => {
      tone(o, { t, f: 1700, f1: 6800, dur: 0.56, gain: 0.022, a: 0.12, vib: { rate: 28, depth: 18 } });
      tone(o, { t: t + 0.56, f: 2200, dur: 0.08, gain: 0.05, a: 0.002 });
    },
  },
  "flash.pop": {
    label: "Flash", family: "Appareil photo", use: "Le flash part.", bus: "fx", gap: 150,
    make: (o, t) => flashPop(o, t),
  },
  "film.wind": {
    label: "Molette", family: "Appareil photo", use: "La pellicule avance d'une pose.", bus: "fx", gap: 400,
    make: (o, t) => {
      let at = 0;
      for (let i = 0; i < 9; i++) {
        noise(o, { t: t + at, dur: 0.014, gain: 0.085, a: 0.0005, type: "bandpass", f: i % 2 ? 2300 : 1700, q: 3 });
        at += 0.058 - i * 0.0035;
      }
      noise(o, { t, dur: 0.42, gain: 0.05, a: 0.05, type: "lowpass", f: 260, q: 0.5 });
      click(o, t + at + 0.01, 0.16, 1500, 0.012);
      tone(o, { t: t + at + 0.01, f: 190, f1: 120, dur: 0.04, gain: 0.1, a: 0.001 });
    },
  },
  "film.empty": {
    label: "Plus de pellicule", family: "Appareil photo", use: "On déclenche à vide.", bus: "fx", gap: 400,
    make: (o, t) => {
      click(o, t, 0.16, 1900, 0.01);
      click(o, t + 0.09, 0.12, 1600, 0.01);
      tone(o, { t: t + 0.1, f: 240, f1: 150, dur: 0.16, gain: 0.09 });
    },
  },
  "focus.lock": {
    label: "Mise au point", family: "Appareil photo", use: "Le sujet entre dans le cadre.", bus: "fx", gap: 250,
    make: (o, t) => {
      tone(o, { t, f: 2100, dur: 0.035, gain: 0.06, a: 0.002 });
      tone(o, { t: t + 0.07, f: 2100, dur: 0.035, gain: 0.06, a: 0.002 });
    },
  },
  whoosh: {
    label: "Passage", family: "Appareil photo", use: "Quelqu'un traverse le cadre. Le son suit le sens du passage.", bus: "fx", gap: 300,
    make: (o, t, p) => {
      const dir = (p.pan ?? 1) >= 0 ? 1 : -1;
      noise(o, { t, dur: 0.55, gain: 0.17, a: 0.24, type: "bandpass", f: 420, f1: 2000, q: 0.7, pan: -dir, pan1: dir });
    },
  },

  // --- Cartes --------------------------------------------------------------
  "card.flip": {
    label: "Carte retournée", family: "Cartes", use: "Une carte se retourne.", bus: "fx", gap: 120,
    make: (o, t) => {
      noise(o, { t, dur: 0.1, gain: 0.1, type: "bandpass", f: 900, f1: 3200, q: 0.7, a: 0.015 });
      noise(o, { t: t + 0.09, dur: 0.05, gain: 0.12, type: "lowpass", f: 500, q: 0.5, a: 0.001 });
      tone(o, { t: t + 0.09, f: 200, f1: 130, dur: 0.04, gain: 0.08, a: 0.001 });
    },
  },
  "card.deal": {
    label: "Carte posée", family: "Cartes", use: "Les cartes arrivent dans la grille.", bus: "fx", gap: 25, jitter: 0.08,
    make: (o, t) => {
      noise(o, { t, dur: 0.035, gain: 0.12, type: "bandpass", f: 3000, f1: 1800, q: 1 });
      tone(o, { t, f: 900, f1: 600, dur: 0.02, gain: 0.045, a: 0.001 });
    },
  },
  "card.pick": {
    label: "Carte ouverte", family: "Cartes", use: "On ouvre la fiche d'une carte.", bus: "fx", gap: 100, jitter: 0.03,
    make: (o, t) => {
      noise(o, { t, dur: 0.06, gain: 0.04, type: "bandpass", f: 1500, f1: 3500, q: 0.8 });
      tone(o, { t, f: 180, f1: 120, dur: 0.05, gain: 0.11, a: 0.001 });
      ping(o, { t: t + 0.02, f: C6, partials: [1], dur: 0.08, gain: 0.05 });
    },
  },

  // --- Révélation ----------------------------------------------------------
  "reveal.step": {
    label: "Aura qui grimpe", family: "Révélation", use: "Un palier de rareté pendant le suspense (rang 0 à 5).", bus: "fx", gap: 80,
    make: (o, t, p) => {
      const r = rk(p);
      const f = RARITY_SCALE[r];
      tone(o, { t, f, dur: 0.34, gain: 0.12, type: "triangle", a: 0.012, wet: 0.25 });
      tone(o, { t, f: f / 2, dur: 0.42, gain: 0.07, a: 0.012 });
      noise(o, { t, dur: 0.26, gain: 0.03, a: 0.2, type: "bandpass", f: 600, f1: 1500 + r * 700, q: 1.2 });
      click(o, t, 0.03, 3000, 0.005);
    },
  },
  "reveal.final": {
    label: "Révélation", family: "Révélation", use: "La carte se retourne. De plus en plus spectaculaire avec la rareté (rang 0 à 5).", bus: "fx", gap: 300,
    make: (o, t, p) => {
      const r = rk(p);
      const root = RARITY_SCALE[r];
      shutterClicks(o, t, 0.9);
      flashPop(o, t + 0.02, 0.35 + r * 0.08);
      const chord = r >= 4 ? [1, 1.2, 1.5, 2, 2.4, 3] : r >= 2 ? [1, 1.2, 1.5, 2] : [1, 1.5];
      chord.forEach((m, i) => tone(o, { t: t + 0.1 + i * 0.045, f: root * m, dur: 0.9 + r * 0.2, gain: 0.075, type: "triangle", a: 0.01, wet: 0.35 }));
      if (r >= 3) sparkle(o, t + 0.15, 4 + r * 2, 0.5 + r * 0.12, 0.022);
      if (r >= 4) {
        thump(o, t + 0.08, 0.3, 90, 38, 0.5);
        [4, 6].forEach((m, i) => tone(o, { t: t + 0.25 + i * 0.1, f: root * m, dur: 1.5, gain: 0.014, a: 0.2, wet: 0.5, vib: { rate: 5.5, depth: 14 } }));
      }
      if (r >= 5) {
        // Le mythe a droit à un second accord, une quarte plus haut : la levée.
        [1, 1.2, 1.5, 2].forEach((m, i) => tone(o, { t: t + 0.62 + i * 0.04, f: root * 1.335 * m, dur: 1.5, gain: 0.06, type: "triangle", a: 0.02, wet: 0.45 }));
        noise(o, { t: t + 0.1, dur: 0.6, gain: 0.03, a: 0.5, type: "highpass", f: 3000 });
        sparkle(o, t + 0.7, 10, 0.8, 0.02);
      }
    },
  },

  // --- Récompenses ---------------------------------------------------------
  coin: {
    label: "Jeton", family: "Récompenses", use: "Quelques jetons gagnés.", bus: "fx", gap: 60, jitter: 0.02,
    make: (o, t) => coin(o, t),
  },
  coins: {
    label: "Pluie de jetons", family: "Récompenses", use: "Beaucoup de jetons d'un coup.", bus: "fx", gap: 400,
    make: (o, t) => {
      for (let i = 0; i < 5; i++) coin(o, t + i * 0.075 + o.rnd() * 0.02, 0.75, [0, 2, 3, 7, 5][i]);
    },
  },
  xp: {
    label: "Expérience", family: "Récompenses", use: "Une carte gagne de l'expérience.", bus: "fx", gap: 150,
    make: (o, t) => {
      tone(o, { t, f: 420, f1: 1260, dur: 0.16, gain: 0.1, a: 0.004 });
      tone(o, { t, f: 630, f1: 1890, dur: 0.16, gain: 0.04, type: "triangle", a: 0.004 });
    },
  },
  levelup: {
    label: "Niveau gagné", family: "Récompenses", use: "Une carte ou un joueur monte de niveau.", bus: "fx", gap: 600,
    make: (o, t) => {
      [C5, Eb5, G5, Bb5, D6, G6].forEach((f, i) => tone(o, { t: t + i * 0.07, f, dur: 0.24, gain: 0.11, type: "triangle", a: 0.003, wet: 0.3 }));
      thump(o, t, 0.2, 130, 55, 0.14);
      sparkle(o, t + 0.3, 6, 0.4, 0.025);
    },
  },
  trade: {
    label: "Échange conclu", family: "Récompenses", use: "Un échange est accepté.", bus: "fx", gap: 500,
    make: (o, t) => {
      ping(o, { t, f: G5, partials: [1, 2], dur: 0.14, gain: 0.1, pan: -0.5 });
      ping(o, { t: t + 0.1, f: C6, partials: [1, 2], dur: 0.14, gain: 0.1, pan: 0.5 });
      coin(o, t + 0.22, 0.8);
    },
  },

  // --- Combat --------------------------------------------------------------
  hit: {
    label: "Coup", family: "Combat", use: "Une attaque touche.", bus: "fx", gap: 50, jitter: 0.06,
    make: (o, t) => hit(o, t),
  },
  crit: {
    label: "Coup critique", family: "Combat", use: "Coup critique ou super efficace.", bus: "fx", gap: 80,
    make: (o, t) => {
      hit(o, t, 1.1);
      ping(o, { t, f: 2900, partials: [1, 1.5, 2.2], dur: 0.3, gain: 0.06, wet: 0.2 });
      noise(o, { t, dur: 0.08, gain: 0.1, type: "highpass", f: 4000, a: 0.0005 });
    },
  },
  heal: {
    label: "Soin", family: "Combat", use: "Une carte récupère des PV.", bus: "fx", gap: 120,
    make: (o, t) => {
      tone(o, { t, f: C5, f1: G5, dur: 0.3, gain: 0.09, a: 0.02, wet: 0.3, vib: { rate: 6, depth: 10 } });
      tone(o, { t: t + 0.04, f: Eb5, f1: Bb5, dur: 0.3, gain: 0.06, type: "triangle", a: 0.02, wet: 0.3 });
      sparkle(o, t + 0.12, 3, 0.2, 0.02);
    },
  },
  shield: {
    label: "Bouclier", family: "Combat", use: "La défense monte.", bus: "fx", gap: 120,
    make: (o, t) => {
      ping(o, { t, f: 196, partials: [1, 1.5, 2.76, 5.4], dur: 0.42, gain: 0.13, wet: 0.25 });
      noise(o, { t, dur: 0.05, gain: 0.08, type: "lowpass", f: 700, q: 0.5, a: 0.001 });
    },
  },
  boost: {
    label: "Boost", family: "Combat", use: "L'attaque monte.", bus: "fx", gap: 120,
    make: (o, t) => {
      tone(o, { t, f: 196, f1: 587, dur: 0.22, gain: 0.06, type: "sawtooth", lp: 900, lp1: 3000, a: 0.01 });
      ping(o, { t: t + 0.2, f: G5, partials: [1, 2], dur: 0.16, gain: 0.07, wet: 0.2 });
    },
  },
  stun: {
    label: "Étourdi", family: "Combat", use: "Une carte est sonnée.", bus: "fx", gap: 150,
    make: (o, t) => {
      tone(o, { t, f: 620, dur: 0.34, gain: 0.13, a: 0.004, vib: { rate: 17, depth: 280 } });
      tone(o, { t, f: 930, dur: 0.3, gain: 0.03, type: "triangle", a: 0.004, vib: { rate: 17, depth: 280 } });
    },
  },
  ko: {
    label: "K.-O.", family: "Combat", use: "Une carte tombe.", bus: "fx", gap: 200,
    make: (o, t) => {
      tone(o, { t, f: 440, f1: 55, dur: 0.38, gain: 0.13, type: "triangle", a: 0.004 });
      thump(o, t + 0.3, 0.27, 110, 36, 0.2);
      noise(o, { t: t + 0.3, dur: 0.12, gain: 0.12, type: "lowpass", f: 500, q: 0.5, a: 0.001 });
    },
  },
  victory: {
    label: "Victoire", family: "Combat", use: "Combat gagné.", bus: "fx", gap: 1000,
    make: (o, t) => {
      const line: [number, number, number][] = [[C5, 0, 0.14], [Eb5, 0.13, 0.14], [G5, 0.26, 0.14], [C6, 0.39, 0.7]];
      line.forEach(([f, at, dur]) => {
        tone(o, { t: t + at, f, dur, gain: 0.12, type: "triangle", a: 0.004, wet: 0.35 });
        tone(o, { t: t + at, f, dur, gain: 0.03, type: "sawtooth", lp: 2200, a: 0.004 });
      });
      [G4, C5, Eb5].forEach((f) => tone(o, { t: t + 0.39, f, dur: 0.7, gain: 0.05, type: "triangle", a: 0.01, wet: 0.35 }));
      thump(o, t + 0.39, 0.22, 120, 50, 0.16);
      sparkle(o, t + 0.45, 6, 0.4, 0.02);
    },
  },
  defeat: {
    label: "Défaite", family: "Combat", use: "Combat perdu.", bus: "fx", gap: 1000,
    make: (o, t) => {
      const line: [number, number, number][] = [[233.08, 0, 0.26], [220, 0.28, 0.26], [207.65, 0.56, 0.7]];
      line.forEach(([f, at, dur], i) => tone(o, {
        t: t + at, f, f1: i === 2 ? f * 0.94 : f, dur, gain: 0.1, type: "sawtooth", lp: 1300, lp1: 420, a: 0.02,
        vib: i === 2 ? { rate: 5.5, depth: 30 } : undefined, wet: 0.2,
      }));
    },
  },

  // --- Jetable -------------------------------------------------------------
  boot: {
    label: "Réveil", family: "Jetable", use: "Le jeu s'allume : le flash part et un accord s'installe.", bus: "fx", gap: 1500,
    make: (o, t) => {
      flashPop(o, t, 0.7);
      [C4, Eb4, G4, Bb4, D5].forEach((f, i) => tone(o, { t: t + 0.05 + i * 0.035, f, dur: 1.5, gain: 0.045, a: 0.05, wet: 0.5 }));
    },
  },
  wake: {
    label: "Jetable se réveille", family: "Jetable", use: "Il ouvre l'œil.", bus: "fx", gap: 300,
    make: (o, t) => {
      click(o, t, 0.12, 2400, 0.008);
      tone(o, { t: t + 0.02, f: 260, f1: 640, dur: 0.1, gain: 0.1, type: "triangle", a: 0.004 });
      click(o, t + 0.12, 0.08, 3200, 0.006);
    },
  },
  stamp: {
    label: "Tampon", family: "Jetable", use: "On signe le code. Un coup de tampon.", bus: "fx", gap: 300,
    make: (o, t) => {
      thump(o, t, 0.42, 95, 38, 0.16);
      noise(o, { t, dur: 0.07, gain: 0.25, type: "lowpass", f: 1800, f1: 300, q: 0.5, a: 0.0005 });
      noise(o, { t: t + 0.05, dur: 0.12, gain: 0.035, type: "bandpass", f: 3500, q: 0.8, a: 0.01 });
    },
  },
  fail: {
    label: "Raté", family: "Jetable", use: "Le trombone triste, pour les photos de lampadaires.", bus: "fx", gap: 800,
    make: (o, t) => {
      tone(o, { t, f: 293.66, f1: 277.18, dur: 0.3, gain: 0.1, type: "sawtooth", lp: 1500, lp1: 600, a: 0.02 });
      tone(o, { t: t + 0.32, f: 261.63, f1: 240, dur: 0.62, gain: 0.1, type: "sawtooth", lp: 1400, lp1: 420, a: 0.02, vib: { rate: 5.5, depth: 32 }, wet: 0.15 });
    },
  },
  judge: {
    label: "Verdict", family: "Jetable", use: "Jetable rend son jugement sur ta photo.", bus: "fx", gap: 300,
    make: (o, t) => {
      thump(o, t, 0.24, 140, 60, 0.1);
      ping(o, { t: t + 0.01, f: Bb4, partials: [1, 2, 3.01], dur: 0.3, gain: 0.09, wet: 0.25 });
    },
  },
} satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof SOUNDS;
export const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];
