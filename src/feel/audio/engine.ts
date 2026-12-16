/**
 * Le moteur audio : un seul AudioContext pour tout le jeu.
 *
 *   sons d'interface ─┐
 *   sons de jeu ──────┼─► volume général ─► limiteur ─► haut-parleur
 *   voix de Jetable ──┘         ▲
 *        └─► réverbération ─────┘
 *
 * Trois règles de politesse :
 *  1. Rien ne joue avant un geste du joueur (les navigateurs l'interdisent de toute façon).
 *  2. On se mélange à la musique du joueur au lieu de la couper (session « ambient » sur iPhone,
 *     qui respecte aussi le bouton silencieux).
 *  3. Un même son ne peut pas se déclencher en rafale (écart minimal par son).
 */
import { SOUNDS, type Bus, type SoundId, type SoundOpts } from "./sounds.ts";
import { makeImpulse, makeNoise, type Out } from "./synth.ts";
import { blip, type BlipSpec } from "./voice.ts";

const BUS_LEVEL: Record<Bus, number> = { ui: 2.8, fx: 2.2, voice: 2.4 };
const BUSES = Object.keys(BUS_LEVEL) as Bus[];

/** Volume proposé par défaut (le curseur va de 0 à 1). */
export const DEFAULT_VOLUME = 0.8;
/** Gain général quand le curseur est à fond. */
const MASTER_AT_FULL = 1.4;

/** Délai avant le départ d'un son : assez pour que le navigateur programme proprement, inaudible. */
const LEAD = 0.004;
/** Si le contexte met plus longtemps que ça à se réveiller, le son est périmé : on le laisse tomber. */
const STALE_MS = 260;

interface Graph {
  ac: BaseAudioContext;
  master: GainNode;
  out: Record<Bus, Out>;
}

/** Petit générateur pseudo-aléatoire, pour des rendus hors ligne reproductibles. */
export function seeded(seed = 1): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildGraph(ac: BaseAudioContext, rnd: () => number): Graph {
  const master = ac.createGain();
  // Garde-fou : si dix sons tombent en même temps, ça compresse au lieu de saturer.
  const limiter = ac.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 4;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.14;
  // Le compresseur du navigateur remonte le niveau tout seul (+3 dB environ avec ces réglages) : on compense.
  const trim = ac.createGain();
  trim.gain.value = 0.68;
  master.connect(limiter);
  limiter.connect(trim);
  trim.connect(ac.destination);

  const verb = ac.createConvolver();
  verb.buffer = makeImpulse(ac, 0.9, rnd);
  const verbLevel = ac.createGain();
  verbLevel.gain.value = 0.85;
  verb.connect(verbLevel);
  verbLevel.connect(master);

  const noise = makeNoise(ac, 2, rnd);
  const out = {} as Record<Bus, Out>;
  for (const bus of BUSES) {
    const dry = ac.createGain();
    dry.gain.value = BUS_LEVEL[bus];
    dry.connect(master);
    const wet = ac.createGain();
    wet.gain.value = BUS_LEVEL[bus];
    wet.connect(verb);
    out[bus] = { ac, dry, wet, noise, rnd };
  }
  return { ac, master, out };
}

export interface AudioPrefs {
  enabled: boolean;
  /** De 0 à 1. */
  volume: number;
}

export interface ChargeHandle {
  /** Avancement de la charge, de 0 à 1. */
  set(progress: number): void;
  stop(): void;
}

const NO_CHARGE: ChargeHandle = { set() {}, stop() {} };

type AudioCtor = typeof AudioContext;

export class FeelAudio {
  private ac: AudioContext | null = null;
  private graph: Graph | null = null;
  private last = new Map<string, number>();
  private prefs: AudioPrefs = { enabled: true, volume: DEFAULT_VOLUME };
  private armed = false;
  /** Appelé à chaque son réellement lancé. Sert au journal de débogage et aux tests. */
  onPlay: ((id: string, opts?: SoundOpts) => void) | null = null;

  /** Vrai si ce navigateur sait faire du son. */
  get supported(): boolean {
    return typeof window !== "undefined" && !!this.ctor();
  }

  /** Vrai une fois que le joueur a touché l'écran et que le son peut sortir. */
  get unlocked(): boolean {
    return !!this.ac && this.ac.state === "running";
  }

  private ctor(): AudioCtor | undefined {
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    return w.AudioContext ?? w.webkitAudioContext;
  }

  configure(p: Partial<AudioPrefs>): void {
    this.prefs = { ...this.prefs, ...p };
    if (this.graph && this.ac) {
      this.graph.master.gain.setTargetAtTime(this.masterGain(), this.ac.currentTime, 0.02);
    }
  }

  /** Le volume perçu suit à peu près le carré du gain : le curseur paraît linéaire à l'oreille. */
  private masterGain(): number {
    const v = Math.max(0, Math.min(1, this.prefs.volume));
    return this.prefs.enabled ? v * v * MASTER_AT_FULL : 0;
  }

  /**
   * À appeler une fois au démarrage, côté navigateur.
   * Pose les écouteurs qui débloquent le son au premier geste et le réveillent au retour sur l'onglet.
   */
  arm(): void {
    if (this.armed || typeof window === "undefined") return;
    this.armed = true;
    try {
      // Safari : le son du jeu se mélange à la musique en cours et respecte le bouton silencieux.
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) session.type = "ambient";
    } catch {
      /* Pas grave : comportement par défaut. */
    }
    const wake = () => this.unlock();
    // Les seuls événements que les navigateurs acceptent comme « geste » pour lancer du son.
    for (const type of ["pointerup", "touchend", "mousedown", "keydown", "click"]) {
      window.addEventListener(type, wake, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", () => {
      if (!this.ac) return;
      if (document.hidden) void this.ac.suspend().catch(() => {});
      else void this.ac.resume().catch(() => {});
    });
  }

  /** Crée ou réveille le contexte. N'a d'effet que pendant un geste du joueur. */
  unlock(): void {
    if (typeof window === "undefined" || !this.prefs.enabled) return;
    if (!this.ac) {
      const Ctor = this.ctor();
      if (!Ctor) return;
      try {
        this.ac = new Ctor({ latencyHint: "interactive" });
        this.graph = buildGraph(this.ac, Math.random);
        this.graph.master.gain.value = this.masterGain();
      } catch {
        this.ac = null;
        this.graph = null;
        return;
      }
    }
    if (this.ac.state !== "running" && !document.hidden) void this.ac.resume().catch(() => {});
  }

  /** L'heure du contexte audio, pour synchroniser une animation sur un son. */
  now(): number {
    return this.ac?.currentTime ?? 0;
  }

  /**
   * Joue un son. Retourne vrai s'il est parti (ou va partir dans l'instant).
   * Ne lève jamais d'erreur : un jeu sans son reste un jeu.
   */
  play(id: SoundId, opts: SoundOpts = {}): boolean {
    const def = SOUNDS[id];
    if (!def || !this.prefs.enabled || this.prefs.volume <= 0) return false;
    if (typeof document === "undefined" || document.hidden) return false;
    const stamp = performance.now();
    const gap = "gap" in def && def.gap ? def.gap : 0;
    const prev = this.last.get(id);
    if (prev !== undefined && stamp - prev < gap) return false;
    if (!this.ac || !this.graph) return false;
    this.last.set(id, stamp);

    const fire = () => {
      const g = this.graph;
      if (!g) return;
      try {
        const base = g.out[def.bus];
        const jitter = "jitter" in def && def.jitter ? 1 + (Math.random() * 2 - 1) * def.jitter : 1;
        const o: Out = { ...base, tune: (opts.pitch ?? 1) * jitter, level: opts.vol ?? 1 };
        def.make(o, g.ac.currentTime + LEAD, opts);
        this.onPlay?.(id, opts);
      } catch {
        /* Un son raté ne doit jamais casser l'interface. */
      }
    };

    if (this.ac.state === "running") {
      fire();
      return true;
    }
    // Le contexte dort (premier geste, retour d'un appel) : on le réveille et on joue s'il fait vite.
    void this.ac
      .resume()
      .then(() => {
        if (performance.now() - stamp < STALE_MS) fire();
      })
      .catch(() => {});
    return true;
  }

  /** Une syllabe de Jetable. */
  say(spec: BlipSpec): void {
    if (!this.prefs.enabled || !this.ac || !this.graph || this.ac.state !== "running" || document.hidden) return;
    try {
      blip(this.graph.out.voice, this.ac.currentTime + LEAD, spec);
    } catch {
      /* Silence. */
    }
  }

  /**
   * Le condensateur du flash qui se charge tant qu'on maintient le doigt.
   * Sert au « maintiens pour jurer » du tutoriel.
   */
  charge(): ChargeHandle {
    if (!this.prefs.enabled || !this.ac || !this.graph || this.ac.state !== "running") return NO_CHARGE;
    try {
      const ac = this.ac;
      const { dry, wet } = this.graph.out.fx;
      const t = ac.currentTime;
      const whine = ac.createOscillator();
      whine.type = "sine";
      whine.frequency.value = 900;
      const hum = ac.createOscillator();
      hum.type = "sawtooth";
      hum.frequency.value = 82;
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 380;
      const humGain = ac.createGain();
      humGain.gain.value = 0.5;
      const vol = ac.createGain();
      vol.gain.setValueAtTime(0.0001, t);
      whine.connect(vol);
      hum.connect(lp);
      lp.connect(humGain);
      humGain.connect(vol);
      vol.connect(dry);
      const send = ac.createGain();
      send.gain.value = 0.2;
      vol.connect(send);
      send.connect(wet);
      whine.start(t);
      hum.start(t);
      let stopped = false;
      return {
        set(progress: number) {
          if (stopped) return;
          const p = Math.max(0, Math.min(1, progress));
          const at = ac.currentTime;
          whine.frequency.setTargetAtTime(900 * Math.pow(2, p * 2.6), at, 0.04);
          hum.frequency.setTargetAtTime(82 * Math.pow(2, p * 1.2), at, 0.04);
          lp.frequency.setTargetAtTime(380 + p * 1800, at, 0.04);
          vol.gain.setTargetAtTime(0.012 + p * 0.05, at, 0.03);
        },
        stop() {
          if (stopped) return;
          stopped = true;
          const at = ac.currentTime;
          vol.gain.cancelScheduledValues(at);
          vol.gain.setTargetAtTime(0.0001, at, 0.025);
          whine.stop(at + 0.2);
          hum.stop(at + 0.2);
        },
      };
    } catch {
      return NO_CHARGE;
    }
  }
}

export interface Rendered {
  buffer: AudioBuffer;
  /** Crête, en dBFS. */
  peakDb: number;
  /** Niveau moyen sur la partie audible, en dBFS. */
  rmsDb: number;
  /** Durée audible, en secondes. */
  duration: number;
}

const db = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

/**
 * Fabrique un son hors ligne, à travers la même chaîne que le direct.
 * Sert aux tests (aucun son ne doit saturer ni rester muet) et aux formes d'onde du labo.
 */
export async function renderOffline(
  id: SoundId | "voice",
  opts: SoundOpts & { text?: string } = {},
  sampleRate = 44100,
  seed = 7,
): Promise<Rendered> {
  const w = globalThis as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const Ctor = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Ctor) throw new Error("OfflineAudioContext indisponible");
  const seconds = 3.6;
  const ac = new Ctor(2, Math.floor(sampleRate * seconds), sampleRate);
  const rnd = seeded(seed);
  const g = buildGraph(ac, rnd);
  g.master.gain.value = DEFAULT_VOLUME * DEFAULT_VOLUME * MASTER_AT_FULL;
  const start = 0.02;
  if (id === "voice") {
    const text = opts.text ?? "Bonjour.";
    const chars = [...text];
    let at = start;
    chars.forEach((ch, i) => {
      if (/[\p{L}\p{N}]/u.test(ch)) {
        if (i % 2 === 0) blip(g.out.voice, at, { ch, progress: i / chars.length, ending: text.trim().slice(-1) });
        at += 0.034;
      } else at += ch === " " ? 0.034 : 0.2;
    });
  } else {
    const def = SOUNDS[id];
    def.make({ ...g.out[def.bus], tune: opts.pitch ?? 1, level: opts.vol ?? 1 }, start, opts);
  }
  const buffer = await ac.startRendering();
  let peak = 0;
  let lastLoud = 0;
  let firstLoud = -1;
  const floor = 0.0015;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const d = buffer.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > peak) peak = a;
      if (a > floor) {
        if (firstLoud < 0 || i < firstLoud) firstLoud = i;
        if (i > lastLoud) lastLoud = i;
      }
    }
  }
  let sum = 0;
  let n = 0;
  if (firstLoud >= 0) {
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const d = buffer.getChannelData(ch);
      for (let i = firstLoud; i <= lastLoud; i++) {
        sum += d[i] * d[i];
        n++;
      }
    }
  }
  return {
    buffer,
    peakDb: db(peak),
    rmsDb: n ? db(Math.sqrt(sum / n)) : -Infinity,
    duration: firstLoud >= 0 ? (lastLoud - firstLoud) / sampleRate : 0,
  };
}

/** Le moteur du jeu. Un seul pour toute l'application. */
export const audio = new FeelAudio();
