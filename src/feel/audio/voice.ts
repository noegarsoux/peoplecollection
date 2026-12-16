/**
 * La voix de Jetable. Il ne parle pas vraiment : il marmonne, une syllabe par lettre,
 * comme les personnages des jeux qui n'ont pas de budget doublage.
 *
 * Une dent de scie grave passe dans deux filtres qui imitent une voyelle.
 * Chaque voyelle du texte a ses deux formants, donc le marmonnement suit la phrase.
 * La fin de phrase retombe (il est blasé) ; une question remonte.
 */
import type { Out } from "./synth.ts";

/** Deux formants par voyelle, en Hz. */
const FORMANTS: Record<string, [number, number]> = {
  a: [760, 1250],
  e: [520, 1750],
  i: [330, 2150],
  o: [460, 900],
  u: [340, 820],
  y: [330, 2000],
};
const NEUTRAL: [number, number] = [500, 1500];

const strip = (ch: string) => ch.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Vrai si ce caractère doit faire un son (lettre ou chiffre). */
export const isVoiced = (ch: string) => /[\p{L}\p{N}]/u.test(ch);

export interface BlipSpec {
  ch: string;
  /** Avancement dans la phrase, de 0 à 1. */
  progress?: number;
  /** Ponctuation qui termine la phrase. */
  ending?: string;
  /** Hauteur de base, en Hz. Jetable a la voix basse. */
  pitch?: number;
  vol?: number;
}

export function blip(o: Out, t: number, s: BlipSpec): void {
  const { ac } = o;
  const ch = strip(s.ch).charAt(0);
  const vowel = FORMANTS[ch];
  const [f1, f2] = vowel ?? NEUTRAL;
  const dur = vowel ? 0.075 : 0.05;
  const vol = (s.vol ?? 1) * (vowel ? 1 : 0.7);

  // Intonation : plate, puis qui retombe en fin de phrase. Une question remonte.
  const p = s.progress ?? 0;
  let bend = 1;
  if (p > 0.75) bend = s.ending === "?" ? 1 + (p - 0.75) * 1.1 : 1 - (p - 0.75) * 0.6;
  if (s.ending === "!") bend *= 1.06;
  const f0 = (s.pitch ?? 118) * bend * (0.95 + o.rnd() * 0.1);

  const osc = ac.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(f0, t);
  osc.frequency.exponentialRampToValueAtTime(f0 * 0.93, t + dur);

  const env = ac.createGain();
  env.gain.value = 0.0001;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.5 * vol, t + 0.006);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  for (const [f, level] of [[f1, 1], [f2, 0.55]] as const) {
    const bp = ac.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = f;
    bp.Q.value = 7;
    const g = ac.createGain();
    g.gain.value = level;
    osc.connect(bp);
    bp.connect(g);
    g.connect(env);
  }
  // Un peu de fondamental, pour que la voix garde du corps sur un haut-parleur de téléphone.
  const body = ac.createGain();
  body.gain.value = 0.05;
  const lp = ac.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 900;
  osc.connect(lp);
  lp.connect(body);
  body.connect(env);

  env.connect(o.dry);
  osc.start(t);
  osc.stop(t + dur + 0.03);

  // Le petit clic mécanique au début de chaque syllabe : c'est un appareil photo qui parle.
  const src = ac.createBufferSource();
  src.buffer = o.noise;
  const hp = ac.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 2800;
  const cg = ac.createGain();
  cg.gain.value = 0.0001;
  cg.gain.setValueAtTime(0.035 * vol, t);
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.008);
  src.connect(hp);
  hp.connect(cg);
  cg.connect(o.dry);
  src.start(t, o.rnd() * (o.noise.duration - 0.05));
  src.stop(t + 0.02);
}
