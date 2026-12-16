"use client";
/**
 * Sons de la révélation, synthétisés à la volée (aucun fichier audio).
 * Une note par palier de rareté, puis un déclic d'obturateur et un accord.
 */
let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

// Gamme pentatonique : chaque palier monte d'un cran, ça sonne toujours juste.
const SCALE = [261.63, 311.13, 392.0, 466.16, 587.33, 783.99];

function tone(freq: number, at: number, dur: number, gain: number, type: OscillatorType = "triangle") {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  const t = ac.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function click(at: number, gain: number) {
  const ac = audio();
  if (!ac) return;
  const len = Math.floor(ac.sampleRate * 0.05);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = ac.createBufferSource();
  const g = ac.createGain();
  const hp = ac.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 1800;
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(hp).connect(g).connect(ac.destination);
  src.start(ac.currentTime + at);
}

export const revealSound = {
  /** À appeler dans le geste de l'utilisateur pour débloquer l'audio. */
  unlock() {
    audio();
  },
  step(rank: number) {
    tone(SCALE[Math.min(rank, SCALE.length - 1)], 0, 0.32, 0.09);
    tone(SCALE[Math.min(rank, SCALE.length - 1)] / 2, 0, 0.4, 0.05, "sine");
  },
  shutter(rank: number) {
    click(0, 0.35);
    click(0.07, 0.22);
    const root = SCALE[Math.min(rank, SCALE.length - 1)];
    const chord = rank >= 4 ? [1, 1.25, 1.5, 2, 2.5] : rank >= 2 ? [1, 1.25, 1.5, 2] : [1, 1.5];
    chord.forEach((m, i) => tone(root * m, 0.1 + i * 0.045, 0.9 + rank * 0.18, 0.06));
  },
};
