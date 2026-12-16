/**
 * Les réglages du joueur et sa progression dans le tutoriel, gardés dans le navigateur.
 *
 * Deux magasins séparés :
 *  - `prefs` : ce que le joueur choisit (son, vibrations, animations, commentaires de Jetable) ;
 *  - `progress` : ce que le jeu retient (tutoriel vu, première carte, installation proposée).
 *
 * Rien ne part sur le serveur. Sur iPhone, l'app installée a son propre stockage,
 * séparé de Safari : le tutoriel ne s'y relance pas, parce qu'on y arrive déjà connecté.
 */

export type MotionPref = "auto" | "full" | "reduced";

export interface Prefs {
  sound: boolean;
  /** De 0 à 1. */
  volume: number;
  haptics: boolean;
  /** "auto" suit le réglage du téléphone. */
  motion: MotionPref;
  /** Jetable commente la partie. */
  jetable: boolean;
}

export interface Progress {
  /** Le prologue (avant la création du compte). */
  prologue: "todo" | "done" | "skipped";
  /** Le joueur a signé le code du photographe, et quand. */
  codeAt: number;
  /** La première vraie capture guidée est terminée. */
  firstCapture: boolean;
  /** Conseils déjà montrés (identifiants). */
  seen: string[];
  /** Nombre de sessions ouvertes. */
  sessions: number;
  /** Proposition d'installation repoussée jusqu'à cette date (ms). */
  installSnooze: number;
  installed: boolean;
  /** Répliques de Jetable déjà dites : identifiant → date (ms). */
  quips: Record<string, number>;
  lastQuipAt: number;
}

export const DEFAULT_PREFS: Prefs = { sound: true, volume: 0.8, haptics: true, motion: "auto", jetable: true };
export const DEFAULT_PROGRESS: Progress = {
  prologue: "todo",
  codeAt: 0,
  firstCapture: false,
  seen: [],
  sessions: 0,
  installSnooze: 0,
  installed: false,
  quips: {},
  lastQuipAt: 0,
};

export const PREFS_KEY = "pc-feel:prefs";
export const PROGRESS_KEY = "pc-feel:progress";
/** Posé dans sessionStorage entre la création du compte et le redémarrage de l'application. */
export const HANDOFF_KEY = "pc-feel:handoff";
/** Posé dans sessionStorage : cette visite a déjà été comptée. */
export const SESSION_KEY = "pc-feel:session";

/** Garde uniquement les champs connus, avec le bon type. Une valeur abîmée retombe sur le défaut. */
export function sanitize<T extends object>(raw: unknown, defaults: T): T {
  const out = { ...defaults };
  if (!raw || typeof raw !== "object") return out;
  const src = raw as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof T & string)[]) {
    const d = defaults[key] as unknown;
    const v = src[key];
    if (v === undefined || v === null) continue;
    if (Array.isArray(d)) {
      if (Array.isArray(v)) (out as Record<string, unknown>)[key] = v.filter((x) => typeof x === "string").slice(-200);
    } else if (typeof d === "object") {
      if (typeof v === "object" && !Array.isArray(v)) (out as Record<string, unknown>)[key] = v;
    } else if (typeof v === typeof d) {
      if (typeof v === "number" && !Number.isFinite(v)) continue;
      (out as Record<string, unknown>)[key] = v;
    }
  }
  return out;
}

export function sanitizePrefs(raw: unknown): Prefs {
  const p = sanitize(raw, DEFAULT_PREFS);
  p.volume = Math.max(0, Math.min(1, p.volume));
  if (!["auto", "full", "reduced"].includes(p.motion)) p.motion = "auto";
  return p;
}

export function sanitizeProgress(raw: unknown): Progress {
  const p = sanitize(raw, DEFAULT_PROGRESS);
  if (!["todo", "done", "skipped"].includes(p.prologue)) p.prologue = "todo";
  return p;
}

export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((cur: T) => Partial<T>)): void;
  subscribe(fn: () => void): () => void;
  /** Valeur côté serveur (rendu initial) : toujours les défauts. */
  server(): T;
  reset(): void;
}

function makeStore<T extends object>(key: string, defaults: T, clean: (raw: unknown) => T): Store<T> {
  let value: T | null = null;
  const subs = new Set<() => void>();
  const read = (): T => {
    if (value) return value;
    if (typeof window === "undefined") return defaults;
    try {
      const raw = window.localStorage.getItem(key);
      value = clean(raw ? JSON.parse(raw) : null);
    } catch {
      // Navigation privée ou stockage plein : on joue quand même, sans mémoire.
      value = clean(null);
    }
    return value;
  };
  const write = (next: T) => {
    value = next;
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Pas de stockage : tant pis. */
    }
    for (const fn of [...subs]) fn();
  };
  if (typeof window !== "undefined") {
    // Un autre onglet a changé les réglages : on suit.
    window.addEventListener("storage", (e) => {
      if (e.key !== key) return;
      value = null;
      for (const fn of [...subs]) fn();
    });
  }
  return {
    get: read,
    set(patch) {
      const cur = read();
      const p = typeof patch === "function" ? patch(cur) : patch;
      write(clean({ ...cur, ...p }));
    },
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
    server: () => defaults,
    reset() {
      write(clean(null));
    },
  };
}

export const prefs = makeStore(PREFS_KEY, DEFAULT_PREFS, sanitizePrefs);
export const progress = makeStore(PROGRESS_KEY, DEFAULT_PROGRESS, sanitizeProgress);

/** Vrai si les animations doivent être réduites (réglage du jeu, sinon réglage du téléphone). */
export function reducedMotion(): boolean {
  const m = prefs.get().motion;
  if (m === "reduced") return true;
  if (m === "full") return false;
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Note un conseil comme vu. Retourne vrai si c'était la première fois. */
export function markSeen(id: string): boolean {
  const cur = progress.get();
  if (cur.seen.includes(id)) return false;
  progress.set({ seen: [...cur.seen, id] });
  return true;
}
