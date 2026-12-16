/**
 * Écoute les appels réseau du jeu, sans y toucher.
 *
 * On enveloppe `window.fetch` : chaque appel repart tel quel et sa réponse revient intacte
 * à celui qui l'a demandée. On lit une copie de la réponse, pour savoir ce qui vient de se passer
 * (carte capturée, combat gagné, jetons du jour) et publier l'événement correspondant.
 *
 * Pourquoi ici plutôt que dans les composants : le module doit pouvoir être retiré
 * en supprimant une ligne dans app/layout.tsx, sans rien casser d'autre.
 */
import { emit } from "../bus.ts";
import { freshMemory, interesting, interpret, mutates, type Seen } from "./interpret.ts";

/** Le `state` est relu toutes les 20 s par l'app : inutile de le décoder à chaque fois. */
const STATE_EVERY_MS = 60_000;

const mem = freshMemory();
let stateDue = true;
let stateAt = 0;
let booted = false;

type FetchArgs = Parameters<typeof fetch>;

function describe(input: FetchArgs[0], init: FetchArgs[1]): { method: string; path: string; body: Record<string, unknown> | null } | null {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return null;
  const path = decodeURIComponent(url.pathname.slice(5)).replace(/\/+$/, "");
  const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
  if (!interesting(method, path)) return null;
  let body: Record<string, unknown> | null = null;
  if (typeof init?.body === "string") {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = null;
    }
  }
  return { method, path, body };
}

function publish(seen: Seen): void {
  for (const e of interpret(seen, mem)) {
    if (e.type === "boot") booted = true;
    emit(e);
  }
}

function watch(call: NonNullable<ReturnType<typeof describe>>, pending: Promise<Response>): void {
  const { method, path, body } = call;
  if (method === "POST" && path === "capture") emit({ type: "capture.start" });
  pending.then(
    (res) => {
      if (mutates(method, path) && res.ok) stateDue = true;
      if (path === "state") {
        const now = Date.now();
        if (!res.ok || (!stateDue && now - stateAt < STATE_EVERY_MS)) return;
        stateDue = false;
        stateAt = now;
      }
      // La copie se lit à part : l'application reçoit sa réponse entière, comme si de rien n'était.
      res
        .clone()
        .json()
        .catch(() => null)
        .then((json) => publish({ method, path, body, status: res.status, json }));
    },
    () => {
      // Pas de réseau (ou requête annulée).
      if (path === "capture") publish({ method, path, body, status: 0, json: null });
      if (path === "me" && !booted) {
        booted = true;
        emit({ type: "boot", who: "offline" });
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) emit({ type: "net", online: false });
    },
  );
}

const FLAG = "__feelNetTap";

/** À appeler le plus tôt possible côté navigateur, avant que l'application fasse son premier appel. */
export function installNetTap(): void {
  if (typeof window === "undefined") return;
  const w = window as unknown as Record<string, unknown>;
  if (w[FLAG]) return;
  w[FLAG] = true;
  const original = window.fetch;
  window.fetch = function feelFetch(this: unknown, ...args: FetchArgs): Promise<Response> {
    const pending = original.apply(this as typeof globalThis, args);
    try {
      const call = describe(args[0], args[1]);
      if (call) watch(call, pending);
    } catch {
      /* Observer ne doit jamais gêner l'appel. */
    }
    return pending;
  };
  window.addEventListener("online", () => emit({ type: "net", online: true }));
  window.addEventListener("offline", () => emit({ type: "net", online: false }));
}

/** Ce que le module sait du joueur (lecture seule). */
export function netMemory(): Readonly<typeof mem> {
  return mem;
}
