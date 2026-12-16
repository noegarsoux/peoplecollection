// Sons synthétisés avec WebAudio : aucun fichier audio à charger.
const KEY = 'bst-muted';
let ctx: AudioContext | null = null;
let muted: boolean | null = null;

export function isMuted(): boolean {
  if (muted === null) {
    try {
      muted = localStorage.getItem(KEY) === '1';
    } catch {
      muted = false;
    }
  }
  return muted;
}
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem(KEY, m ? '1' : '0');
  } catch {
    /* stockage indisponible */
  }
}

function audio(): AudioContext | null {
  if (isMuted() || typeof window === 'undefined') return null;
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.12, to?: number, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.2, cutoff = 1800, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export function vibrate(pattern: number | number[]) {
  try {
    if (!isMuted()) navigator.vibrate?.(pattern);
  } catch {
    /* pas de vibreur */
  }
}

export const sfx = {
  select: () => tone(660, 0.06, 'triangle', 0.08),
  swing: () => tone(520, 0.14, 'sawtooth', 0.05, 140),
  hit: (crit = false) => {
    noise(crit ? 0.28 : 0.16, crit ? 0.4 : 0.26, crit ? 3200 : 1500);
    tone(crit ? 180 : 140, 0.16, 'square', 0.14, 50);
    vibrate(crit ? [30, 30, 60] : 25);
  },
  block: () => {
    tone(900, 0.08, 'triangle', 0.12, 600);
    noise(0.08, 0.12, 5000);
  },
  miss: () => tone(700, 0.2, 'sine', 0.07, 250),
  heal: () => [523, 659, 784].forEach((f, i) => tone(f, 0.16, 'sine', 0.09, undefined, i * 0.07)),
  buff: () => tone(330, 0.22, 'triangle', 0.1, 880),
  debuff: () => tone(520, 0.25, 'triangle', 0.1, 160),
  status: () => {
    tone(440, 0.08, 'square', 0.06);
    tone(370, 0.14, 'square', 0.06, undefined, 0.08);
  },
  enter: () => {
    noise(0.12, 0.1, 900);
    tone(220, 0.14, 'triangle', 0.1, 440);
  },
  faint: () => {
    tone(330, 0.5, 'sawtooth', 0.12, 45);
    noise(0.35, 0.18, 500, 0.15);
    vibrate([60, 40, 120]);
  },
  ready: () => [392, 523, 659, 1047].forEach((f, i) => tone(f, 0.18, 'square', 0.08, undefined, i * 0.08)),
  ult: () => {
    tone(70, 1.1, 'sawtooth', 0.16, 320);
    noise(1.0, 0.14, 700);
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'square', 0.07, undefined, 0.55 + i * 0.07));
    vibrate([40, 40, 40, 40, 200]);
  },
  siren: () => {
    for (let i = 0; i < 3; i++) {
      tone(620, 0.18, 'square', 0.08, 880, i * 0.36);
      tone(880, 0.18, 'square', 0.08, 620, i * 0.36 + 0.18);
    }
    vibrate([100, 60, 100]);
  },
  turn: () => tone(880, 0.05, 'sine', 0.05),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, 'square', 0.09, undefined, i * 0.11)),
  lose: () => [392, 349, 311, 233].forEach((f, i) => tone(f, 0.32, 'triangle', 0.1, undefined, i * 0.2)),
  intro: () => {
    tone(90, 0.5, 'sawtooth', 0.14, 45);
    noise(0.4, 0.2, 400);
    tone(440, 0.3, 'square', 0.08, 880, 0.45);
  },
};
