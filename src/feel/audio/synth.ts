/**
 * Briques de synthèse. Aucun fichier audio dans le jeu : tout est fabriqué ici,
 * à la volée, avec des oscillateurs et du bruit filtré.
 *
 * Tout prend un `Out` (le contexte audio et ses sorties) et un instant de départ `t`.
 * Le même code tourne en direct (AudioContext) et hors ligne (OfflineAudioContext),
 * ce qui permet de mesurer chaque son dans les tests.
 */

export interface Out {
  ac: BaseAudioContext;
  /** Sortie directe. */
  dry: AudioNode;
  /** Envoi vers la réverbération. */
  wet: AudioNode;
  /** Deux secondes de bruit blanc, partagées par tous les sons. */
  noise: AudioBuffer;
  /** Hasard (remplaçable pour des rendus reproductibles). */
  rnd: () => number;
  /** Multiplicateur de hauteur appliqué à tout le son (variation, option `pitch`). */
  tune?: number;
  /** Multiplicateur de volume appliqué à tout le son (option `vol`). */
  level?: number;
}

/** Les rampes exponentielles ne peuvent pas atteindre zéro. */
const FLOOR = 0.0001;

export interface ToneSpec {
  t: number;
  dur: number;
  /** Fréquence de départ, en Hz. */
  f: number;
  /** Fréquence d'arrivée (glissando). */
  f1?: number;
  /** Durée du glissando. Par défaut, toute la note. */
  glide?: number;
  type?: OscillatorType;
  gain: number;
  /** Attaque en secondes. */
  a?: number;
  /** Tenue avant la chute, en secondes. */
  hold?: number;
  detune?: number;
  /** Part envoyée à la réverbération, de 0 à 1. */
  wet?: number;
  /** De -1 (gauche) à 1 (droite). */
  pan?: number;
  /** Passe-bas, en Hz. */
  lp?: number;
  /** Arrivée du passe-bas (balayage). */
  lp1?: number;
  /** Vibrato : fréquence en Hz, profondeur en cents. */
  vib?: { rate: number; depth: number };
}

function route(o: Out, node: AudioNode, wet = 0, pan = 0): void {
  let last = node;
  if (pan && typeof (o.ac as BaseAudioContext & { createStereoPanner?: unknown }).createStereoPanner === "function") {
    const p = o.ac.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    last.connect(p);
    last = p;
  }
  last.connect(o.dry);
  if (wet > 0) {
    const send = o.ac.createGain();
    send.gain.value = wet;
    last.connect(send);
    send.connect(o.wet);
  }
}

/** Enveloppe attaque, tenue, chute exponentielle. */
function envelope(g: AudioParam, t: number, a: number, hold: number, dur: number, peak: number): void {
  const top = Math.max(FLOOR, peak);
  // Un gain vaut 1 par défaut : sans cette ligne, un échantillon peut passer à plein volume
  // juste avant `t` (arrondis d'horloge) et faire claquer le haut-parleur.
  g.value = FLOOR;
  g.setValueAtTime(FLOOR, t);
  g.linearRampToValueAtTime(top, t + a);
  if (hold > 0) g.setValueAtTime(top, t + a + hold);
  g.exponentialRampToValueAtTime(FLOOR, t + Math.max(a + hold + 0.005, dur));
}

/** Une note : oscillateur, glissando éventuel, enveloppe. */
export function tone(o: Out, s: ToneSpec): void {
  const { ac } = o;
  const k = o.tune ?? 1;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = s.type ?? "sine";
  osc.frequency.setValueAtTime(s.f * k, s.t);
  if (s.f1 && s.f1 !== s.f) osc.frequency.exponentialRampToValueAtTime(Math.max(1, s.f1 * k), s.t + (s.glide ?? s.dur));
  if (s.detune) osc.detune.value = s.detune;
  if (s.vib) {
    const lfo = ac.createOscillator();
    const depth = ac.createGain();
    lfo.frequency.value = s.vib.rate;
    depth.gain.value = s.vib.depth;
    lfo.connect(depth);
    depth.connect(osc.detune);
    lfo.start(s.t);
    lfo.stop(s.t + s.dur + 0.05);
  }
  envelope(g.gain, s.t, s.a ?? 0.004, s.hold ?? 0, s.dur, s.gain * (o.level ?? 1));
  let head: AudioNode = osc;
  if (s.lp) {
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(s.lp, s.t);
    if (s.lp1) f.frequency.exponentialRampToValueAtTime(s.lp1, s.t + s.dur);
    f.Q.value = 0.8;
    head.connect(f);
    head = f;
  }
  head.connect(g);
  route(o, g, s.wet, s.pan);
  osc.start(s.t);
  osc.stop(s.t + s.dur + 0.05);
}

export interface NoiseSpec {
  t: number;
  dur: number;
  gain: number;
  a?: number;
  hold?: number;
  /** Filtre appliqué au bruit. */
  type?: BiquadFilterType;
  f?: number;
  /** Fréquence d'arrivée du filtre (balayage). */
  f1?: number;
  q?: number;
  wet?: number;
  pan?: number;
  /** Panoramique d'arrivée : le son traverse l'espace. */
  pan1?: number;
}

/** Une bouffée de bruit filtré : clics, souffles, froissements. */
export function noise(o: Out, s: NoiseSpec): void {
  const { ac } = o;
  const src = ac.createBufferSource();
  src.buffer = o.noise;
  src.loop = true;
  const g = ac.createGain();
  const f = ac.createBiquadFilter();
  const k = o.tune ?? 1;
  f.type = s.type ?? "bandpass";
  f.frequency.setValueAtTime((s.f ?? 2000) * k, s.t);
  if (s.f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, s.f1 * k), s.t + s.dur);
  f.Q.value = s.q ?? 0.8;
  envelope(g.gain, s.t, s.a ?? 0.002, s.hold ?? 0, s.dur, s.gain * (o.level ?? 1));
  src.connect(f);
  f.connect(g);
  if (s.pan1 !== undefined && typeof (ac as BaseAudioContext & { createStereoPanner?: unknown }).createStereoPanner === "function") {
    const p = ac.createStereoPanner();
    p.pan.setValueAtTime(s.pan ?? 0, s.t);
    p.pan.linearRampToValueAtTime(s.pan1, s.t + s.dur);
    g.connect(p);
    p.connect(o.dry);
  } else {
    route(o, g, s.wet, s.pan);
  }
  // Départ au hasard dans le tampon : deux clics ne se ressemblent jamais tout à fait.
  src.start(s.t, o.rnd() * (o.noise.duration - 0.1));
  src.stop(s.t + s.dur + 0.05);
}

/** Un clic sec. */
export function click(o: Out, t: number, gain: number, f = 2600, dur = 0.014, type: BiquadFilterType = "highpass"): void {
  noise(o, { t, dur, gain, a: 0.0005, type, f, q: 0.7 });
}

/** Un tintement : plusieurs partiels qui s'éteignent, pour le métal, le verre et les pièces. */
export function ping(
  o: Out,
  s: { t: number; f: number; dur: number; gain: number; partials?: number[]; type?: OscillatorType; wet?: number; pan?: number; a?: number },
): void {
  const partials = s.partials ?? [1, 2.01, 3.02];
  partials.forEach((ratio, i) => {
    tone(o, {
      t: s.t,
      f: s.f * ratio,
      // Les partiels aigus s'éteignent plus vite, comme sur un vrai objet frappé.
      dur: s.dur / (1 + i * 0.6),
      gain: s.gain / (1 + i * 1.4),
      type: s.type ?? "sine",
      a: s.a ?? 0.002,
      wet: s.wet,
      pan: s.pan,
    });
  });
}

/** Un choc sourd : un sinus qui dégringole, plus un peu de bruit. */
export function thump(o: Out, t: number, gain: number, f = 150, f1 = 45, dur = 0.12): void {
  tone(o, { t, f, f1, dur, gain, a: 0.001, type: "sine" });
  noise(o, { t, dur: dur * 0.5, gain: gain * 0.5, type: "lowpass", f: 900, f1: 200, q: 0.5, a: 0.001 });
}

/** Fabrique le tampon de bruit blanc partagé. */
export function makeNoise(ac: BaseAudioContext, seconds = 2, rnd: () => number = Math.random): AudioBuffer {
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1;
  return buf;
}

/**
 * Réponse impulsionnelle d'une petite pièce : du bruit stéréo qui s'éteint.
 * Sert aux sons qui doivent « avoir de l'air » (révélations, fanfares).
 */
export function makeImpulse(ac: BaseAudioContext, seconds = 1.1, rnd: () => number = Math.random): AudioBuffer {
  const len = Math.floor(ac.sampleRate * seconds);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const decay = Math.pow(1 - i / len, 2.6);
      // Lissage léger : la queue perd ses aigus, comme dans une pièce meublée.
      prev = prev * 0.45 + (rnd() * 2 - 1) * 0.55;
      d[i] = prev * decay;
    }
  }
  return buf;
}

/** Demi-tons vers rapport de fréquence. */
export const semi = (n: number) => Math.pow(2, n / 12);
