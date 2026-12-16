"use client";
/**
 * Le côté « application » : le service worker (coquille hors ligne, fichiers statiques en cache)
 * et les deux petits avis qui vont avec, en haut de l'écran : « hors ligne » et « nouvelle version prête ».
 *
 * Le service worker est public/sw.js. Il ne garde jamais rien de /api/ : les photos sont privées.
 */
import { useEffect, useState } from "react";
import { emit, on } from "../bus.ts";
import { HORS_LIGNE } from "../jetable/lines.ts";
import "../ui/chrome.css";

/** Donne au service worker la liste des fichiers déjà chargés, pour que la prochaine ouverture marche sans réseau. */
function warm(worker: ServiceWorker | null): void {
  if (!worker) return;
  try {
    const urls = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
      .map((r) => r.name)
      .filter((u) => u.startsWith(window.location.origin) && u.includes("/_next/static/"));
    worker.postMessage({ type: "feel:warm", urls: Array.from(new Set(urls)).slice(0, 80) });
  } catch {
    /* Pas grave : le cache se remplira à la prochaine visite. */
  }
}

async function register(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  // Un autre service worker vient de prendre la main alors que la page tournait : c'est une nouvelle version.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) emit({ type: "sw", state: "update" });
  });
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    warm(reg.active);
    emit({ type: "sw", state: "ready" });
  } catch {
    /* Navigation privée, vieux navigateur : le jeu marche sans. */
  }
}

export default function Pwa() {
  const [offline, setOffline] = useState(false);
  const [update, setUpdate] = useState(false);

  useEffect(() => {
    setOffline(navigator.onLine === false);
    const offNet = on("net", (e) => setOffline(!e.online));
    const offSw = on("sw", (e) => e.state === "update" && setUpdate(true));
    // Après le chargement, quand le téléphone a un moment : l'installation ne doit rien ralentir.
    let idle = 0;
    const start = () => {
      idle = window.setTimeout(register, 1200);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      offNet();
      offSw();
      window.clearTimeout(idle);
      window.removeEventListener("load", start);
    };
  }, []);

  if (!offline && !update) return null;
  return (
    <div className="feel-notices" aria-live="polite">
      {offline && <div className="feel-notice">{HORS_LIGNE.chip}</div>}
      {update && (
        <div className="feel-notice">
          {HORS_LIGNE.update}
          <button type="button" data-sound="tap" onClick={() => window.location.reload()}>
            {HORS_LIGNE.reload}
          </button>
        </div>
      )}
    </div>
  );
}
