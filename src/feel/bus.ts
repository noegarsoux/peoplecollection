/**
 * Le fil des événements du jeu. Le module écoute ce qui se passe (appels réseau, clics, DOM)
 * et le traduit en événements simples. Tout le reste (sons, vibrations, Jetable, animations)
 * s'abonne ici et ne sait rien du reste de l'application.
 *
 * Les autres modules peuvent aussi publier : `feel.emit({ type: "battle.ok", won: true, ... })`.
 */

export type Who = "anon" | "user" | "nodb" | "offline";

export interface CardLite {
  id: string;
  nickname: string;
  title?: string;
  rarity: string;
  /** Rang de rareté, de 0 (commune) à 5 (mythique). */
  rank: number;
  holo?: boolean;
}

export interface MemberLite {
  coins: number;
  films: number;
  captures: number;
  wins: number;
  losses: number;
  trades: number;
}

export type FeelEvent =
  /** Le jeu sait qui est devant l'écran. */
  | { type: "boot"; who: Who; username?: string; groups?: number }
  /** L'état du groupe vient d'être lu. */
  | { type: "state"; member: MemberLite; myCards: number; groupCards: number; groupId: string }
  | { type: "capture.start" }
  | { type: "capture.ok"; card: CardLite; first: boolean }
  | { type: "capture.fail"; status: number; reason: "film" | "refus" | "reseau" | "autre"; message?: string }
  | { type: "daily.ok"; coins: number }
  | { type: "battle.ok"; won: boolean; draw: boolean; delta: number; reward: number }
  /** Le déroulé du combat vient de se terminer à l'écran. `won` est inconnu pour un ancien combat rejoué. */
  | { type: "battle.end"; won: boolean | null }
  /** Une photo vient d'être choisie ou prise. */
  | { type: "photo" }
  | { type: "trade"; action: "propose" | "accept" | "decline" | "cancel" }
  | { type: "card"; action: "train" | "delete" | "report" | "unreport" | "rename" | "autre" }
  | { type: "auth"; action: "register" | "login" | "logout"; ok: boolean; message?: string }
  | { type: "group"; action: "create" | "join" }
  /** Jetons gagnés ou dépensés, vus dans l'en-tête. */
  | { type: "coins"; delta: number; total: number }
  | { type: "films"; left: number; max: number }
  | { type: "net"; online: boolean }
  | { type: "nav"; tab: string; index: number; dir: -1 | 0 | 1 }
  | { type: "sheet"; open: boolean }
  | { type: "toast"; kind: "ok" | "error"; text: string }
  /** La révélation animée d'une carte (module cartes) change d'étape. */
  | { type: "reveal"; stage: "sealed" | "charging" | "revealed" }
  /** Étapes du tutoriel. */
  | { type: "tuto"; step: string }
  | { type: "sw"; state: "ready" | "update" | "offline-ready" }
  /** Demande d'ouvrir un écran du module (réglages, installation, tutoriel rejoué). */
  | { type: "ui"; open: "settings" | "install" | "tutorial" }
  /** Faire dire quelque chose à Jetable. `mood` : une de ses humeurs (voir jetable/Jetable.tsx). */
  | { type: "say"; text: string; mood?: string; priority?: 0 | 1 | 2 };

export type FeelEventType = FeelEvent["type"];
type Of<T extends FeelEventType> = Extract<FeelEvent, { type: T }>;
type Handler<T extends FeelEventType> = (e: Of<T>) => void;
type AnyHandler = (e: FeelEvent) => void;

const handlers = new Map<string, Set<AnyHandler>>();
const LOG_SIZE = 120;
const log: { at: number; e: FeelEvent }[] = [];

/** S'abonner à un type d'événement, ou à tout avec "*". Retourne la fonction de désabonnement. */
export function on<T extends FeelEventType>(type: T, fn: Handler<T>): () => void;
export function on(type: "*", fn: AnyHandler): () => void;
export function on(type: string, fn: (e: never) => void): () => void {
  let set = handlers.get(type);
  if (!set) handlers.set(type, (set = new Set()));
  set.add(fn as AnyHandler);
  return () => {
    set.delete(fn as AnyHandler);
  };
}

export function emit(e: FeelEvent): void {
  log.push({ at: Date.now(), e });
  if (log.length > LOG_SIZE) log.shift();
  for (const key of [e.type, "*"]) {
    const set = handlers.get(key);
    if (!set) continue;
    for (const fn of [...set]) {
      try {
        fn(e);
      } catch (err) {
        // Un abonné qui plante ne doit ni casser les autres ni casser le jeu.
        if (typeof console !== "undefined") console.error("[feel]", e.type, err);
      }
    }
  }
}

/** Les derniers événements, du plus ancien au plus récent. Sert au labo et aux tests. */
export function history(): readonly { at: number; e: FeelEvent }[] {
  return log;
}

/** Remet tout à zéro (tests). */
export function resetBus(): void {
  handlers.clear();
  log.length = 0;
}
