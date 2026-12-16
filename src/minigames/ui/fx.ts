/**
 * Petits effets : sons synthétisés (aucun fichier à charger) et vibrations.
 * Tout est facultatif : coupé par le réglage « Son », absent si le navigateur ne sait pas faire.
 */

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean) {
  muted = value;
}

function audio(): AudioContext | null {
  if (muted || typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return null;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, at: number, length: number, type: OscillatorType = "triangle", volume = 0.08) {
  const a = audio();
  if (!a) return;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const start = a.currentTime + at;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(a.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

function buzz(pattern: number | number[]) {
  if (muted || typeof navigator === "undefined" || !navigator.vibrate) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* certains navigateurs refusent hors d'un geste de l'utilisateur */
  }
}

export const fx = {
  tap() {
    tone(520, 0, 0.05, "square", 0.03);
    buzz(8);
  },
  good() {
    tone(660, 0, 0.09);
    tone(880, 0.08, 0.14);
    buzz(18);
  },
  bad() {
    tone(196, 0, 0.22, "sawtooth", 0.06);
    tone(147, 0.12, 0.3, "sawtooth", 0.06);
    buzz([40, 40, 80]);
  },
  coin() {
    tone(988, 0, 0.07, "square", 0.04);
    tone(1319, 0.07, 0.18, "square", 0.04);
    buzz(12);
  },
  win() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.2));
    buzz([20, 40, 20, 40, 60]);
  },
  tick() {
    tone(1200, 0, 0.03, "square", 0.02);
  },
  hit() {
    tone(140, 0, 0.08, "square", 0.05);
  },
  bell() {
    tone(1568, 0, 0.5, "sine", 0.07);
    tone(1568, 0.22, 0.6, "sine", 0.06);
    buzz(60);
  },
};
