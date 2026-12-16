/**
 * Écoute l'écran : les clics et ce qui apparaît ou disparaît dans la page.
 *
 * Un seul écouteur de clics pour tout le document, et un seul observateur de mutations.
 * Rien n'est ajouté dans les composants de l'application : on reconnaît leurs classes.
 * La traduction « élément → son » est dans rules.ts (pur, testé).
 */
import { SOUNDS } from "../audio/sounds.ts";
import { emit } from "../bus.ts";
import { bump, floatText, shake } from "../motion/fx.ts";
import { fire, recentlySemantic, semantic } from "./cues.ts";
import { HOOKS, ROLE_AS_CLASSES } from "./hooks.ts";
import { cueForBattleLine, cueForCard, cueForClick, cueForCoins, navDirection, readPill, type Clicked, type PillRead } from "./rules.ts";

const OFF = HOOKS.off;
const CLICKABLE = HOOKS.clickable;
const isSelected = (el: Element) => el.classList.contains("selected") || el.getAttribute("aria-pressed") === "true";

const known = (id: string) => id in SOUNDS;
const pills = new WeakMap<Element, { kind: string; value: number }>();
let lastPickAt = -1e9;
let dirTimer = 0;

function describe(el: Element): Clicked {
  const input = el as HTMLInputElement;
  const tabs = el.closest(HOOKS.tabs);
  let tab: number | undefined;
  if (tabs && el.tagName === "BUTTON") tab = Array.from(tabs.querySelectorAll("button")).indexOf(el as HTMLButtonElement);
  const role = el.getAttribute("data-feel-role") ?? "";
  return {
    tag: el.tagName.toLowerCase(),
    classes: [...Array.from(el.classList), ...(ROLE_AS_CLASSES[role] ?? [])],
    type: input.type,
    checked: input.checked,
    inert: el.getAttribute("tabindex") === "-1",
    tab,
    current: el.getAttribute("aria-current") === "page",
    dataSound: el.getAttribute("data-sound"),
    dataHaptic: el.getAttribute("data-haptic"),
  };
}

function onClick(e: MouseEvent): void {
  const target = e.target as Element | null;
  if (!target?.closest) return;
  const el = target.closest(HOOKS.card) ?? target.closest(CLICKABLE);
  if (!el || el.closest(OFF) || (el as HTMLButtonElement).disabled) return;
  // L'interrupteur invisible posé sur nos boutons pour l'iPhone : le vrai bouton suit juste derrière.
  if (el.classList.contains("feel-hap-switch")) return;

  if (el.matches(HOOKS.card) && !el.hasAttribute("data-sound")) {
    if (el.getAttribute("tabindex") === "-1") return;
    const was = isSelected(el);
    // On regarde après coup ce que le clic a fait : cocher la carte, ou ouvrir sa fiche.
    window.setTimeout(() => {
      const cue = cueForCard(was, el.isConnected && isSelected(el));
      if (cue.sound === "card.pick") lastPickAt = performance.now();
      fire(cue);
    }, 0);
    return;
  }

  const d = describe(el);
  if (d.tab !== undefined && d.tab >= 0) {
    const tabs = el.closest(HOOKS.tabs)!;
    const from = Array.from(tabs.querySelectorAll("button")).findIndex((b) => b.getAttribute("aria-current") === "page");
    const dir = navDirection(from, d.tab);
    // Le contenu du nouvel onglet arrive du côté où on va (voir feel.css).
    document.documentElement.dataset.feelDir = dir < 0 ? "back" : dir > 0 ? "fwd" : "same";
    window.clearTimeout(dirTimer);
    // Passé l'animation, on oublie le sens : ce qui apparaîtra ensuite n'a pas à glisser de côté.
    dirTimer = window.setTimeout(() => delete document.documentElement.dataset.feelDir, 500);
    emit({ type: "nav", tab: (el.textContent ?? "").trim(), index: d.tab, dir });
  }
  fire(cueForClick(d, known));
}

function onChange(e: Event): void {
  const el = e.target as HTMLInputElement | null;
  if (!el || el.tagName !== "INPUT" || el.closest(OFF)) return;
  if (el.type === "file" && el.files?.length && /image/.test(el.accept || "image")) photoTaken();
}

const find = (el: Element, sel: string): Element | null => (el.matches(sel) ? el : el.querySelector(sel));

/** Lit un compteur : attributs data-value / data-max s'ils existent, sinon le texte. */
function readCounter(el: Element): PillRead | null {
  const role = el.getAttribute("data-feel-role");
  const value = el.getAttribute("data-value");
  if ((role === "coins" || role === "films") && value !== null && value !== "" && Number.isFinite(Number(value))) {
    const max = Number(el.getAttribute("data-max"));
    return { kind: role, value: Number(value), max: Number.isFinite(max) && max > 0 ? max : undefined };
  }
  return readPill(el.textContent ?? "", el.getAttribute("aria-label") ?? "");
}

function readPillOf(el: Element, announce: boolean): void {
  const now = readCounter(el);
  if (!now) return;
  const prev = pills.get(el);
  pills.set(el, now);
  if (now.kind === "films") {
    document.documentElement.dataset.feelFilms = now.value <= 0 ? "empty" : now.max && now.value >= now.max ? "full" : "some";
    if (prev && prev.kind === "films" && prev.value !== now.value && announce) {
      bump(el);
      emit({ type: "films", left: now.value, max: now.max ?? 5 });
      if (now.value < prev.value) floatText(el, "−1 pose", "loss");
    }
    return;
  }
  if (!prev || prev.kind !== now.kind || prev.value === now.value || !announce) return;
  const delta = now.value - prev.value;
  bump(el);
  floatText(el, `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`, delta > 0 ? "gain" : "loss");
  emit({ type: "coins", delta, total: now.value });
  if (!recentlySemantic(1400)) fire(cueForCoins(delta));
}

let lastPhotoAt = -1e9;

/** Une photo vient d'être prise. Deux signaux peuvent le dire (le champ fichier, l'aperçu) : un seul compte. */
function photoTaken(): void {
  const now = performance.now();
  if (now - lastPhotoAt < 1500) return;
  lastPhotoAt = now;
  semantic();
  emit({ type: "photo" });
}

function added(el: Element, batch: { line?: Element }): void {
  // Le module combat fait ses propres sons, mais Jetable veut savoir comment ça s'est fini.
  const end = find(el, HOOKS.bastonEnd);
  if (end) {
    const won = end.classList.contains("bst-end-win") ? true : end.classList.contains("bst-end-lose") ? false : null;
    if (won !== null) emit({ type: "battle.end", won });
    return;
  }
  if (el.closest(OFF)) return;
  if (find(el, HOOKS.shot)) photoTaken();
  if (find(el, HOOKS.reward)) {
    // Le butin arrive juste après la révélation : on laisse l'accord de la carte finir.
    semantic();
    window.setTimeout(() => {
      semantic();
      fire({ sound: "coins", haptic: "coin" });
    }, 380);
  }
  if (find(el, HOOKS.sheet)) {
    emit({ type: "sheet", open: true });
    // Une carte qu'on ouvre a déjà fait son bruit : pas besoin d'en ajouter un.
    if (performance.now() - lastPickAt > 180) fire({ sound: "sheet.open" });
  }
  const ok = find(el, HOOKS.ok);
  if (ok) {
    emit({ type: "toast", kind: "ok", text: (ok.textContent ?? "").trim() });
    if (!recentlySemantic()) fire({ sound: "success", haptic: "success" });
  }
  const err = find(el, HOOKS.error);
  if (err) {
    emit({ type: "toast", kind: "error", text: (err.textContent ?? "").trim() });
    shake(err);
    if (!recentlySemantic()) fire({ sound: "error", haptic: "error" });
  }
  if (el.parentElement?.matches(HOOKS.battleLog)) batch.line = el;
  if (el.matches(HOOKS.battleEnd)) emit({ type: "battle.end", won: null });
  const stage = find(el, HOOKS.stage);
  if (stage) emitStage(stage);
  if (el.matches(HOOKS.counter)) readPillOf(el, false);
  else el.querySelectorAll?.(HOOKS.counter).forEach((p) => readPillOf(p, false));
}

function removed(el: Element): void {
  if (find(el, HOOKS.sheet)) {
    emit({ type: "sheet", open: false });
    fire({ sound: "sheet.close" });
  }
}

function emitStage(el: Element): void {
  const s = el.getAttribute("data-stage");
  if (s === "sealed" || s === "charging" || s === "revealed") emit({ type: "reveal", stage: s });
}

function onMutations(records: MutationRecord[]): void {
  const batch: { line?: Element } = {};
  for (const r of records) {
    if (r.type === "childList") {
      r.addedNodes.forEach((n) => n.nodeType === 1 && added(n as Element, batch));
      r.removedNodes.forEach((n) => n.nodeType === 1 && removed(n as Element));
      const pill = (r.target as Element).closest?.(HOOKS.counter);
      if (pill) readPillOf(pill, true);
    } else if (r.type === "characterData") {
      const pill = r.target.parentElement?.closest(HOOKS.counter);
      if (pill) readPillOf(pill, true);
    } else if (r.type === "attributes") {
      if (r.attributeName === "data-stage") emitStage(r.target as Element);
      else if ((r.target as Element).matches?.(HOOKS.counter)) readPillOf(r.target as Element, true);
    }
  }
  // Plusieurs lignes de combat d'un coup (bouton « Passer ») : un seul bruitage, celui de la dernière.
  if (batch.line) {
    semantic();
    fire(cueForBattleLine(batch.line.textContent ?? ""));
  }
}

const FLAG = "__feelDom";

/** Branche les écouteurs. Retourne de quoi tout débrancher. */
export function installDomSignals(): () => void {
  if (typeof document === "undefined") return () => {};
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return () => {};
  w[FLAG] = true;
  document.addEventListener("click", onClick, true);
  document.addEventListener("change", onChange, true);
  const mo = new MutationObserver(onMutations);
  mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-stage", "data-value", "aria-label"] });
  document.querySelectorAll(HOOKS.counter).forEach((p) => readPillOf(p, false));
  return () => {
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("change", onChange, true);
    mo.disconnect();
    w[FLAG] = false;
  };
}
