"use client";
/**
 * « Mets-moi dans ta poche » : la fenêtre d'installation.
 * Selon le téléphone : un bouton (Android), la marche à suivre (iPhone), ou la vérité (navigateur d'une autre appli).
 */
import { useEffect, useState } from "react";
import { audio } from "../audio/engine.ts";
import { emit } from "../bus.ts";
import { haptic } from "../haptics.ts";
import { Jetable } from "../jetable/Jetable";
import { INSTALL } from "../jetable/lines.ts";
import { FeelSheet } from "../ui/FeelSheet";
import { HapticZone } from "../ui/HapticZone";
import { installWay, onInstallChange, promptInstall, snoozeInstall, type InstallWay } from "./install.ts";

const ICONS: Record<string, React.ReactNode> = {
  dots: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="5" cy="12" r="2" fill="currentColor" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="19" cy="12" r="2" fill="currentColor" />
    </svg>
  ),
  share: (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
      <path d="M12 15V3M8 6.5 12 3l4 3.5M6 10H5v11h14V10h-1" />
    </svg>
  ),
  add: (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
      <path d="M4 4h16v16H4zM12 8v8M8 12h8" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  ),
  menu: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="5" r="2" fill="currentColor" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <circle cx="12" cy="19" r="2" fill="currentColor" />
    </svg>
  ),
};

const STEPS: Partial<Record<InstallWay, { lines: string[]; icons: string[] }>> = {
  ios26: { lines: INSTALL.ios26, icons: ["dots", "share", "add", "check"] },
  ios: { lines: INSTALL.ios, icons: ["share", "add", "check"] },
  menu: { lines: INSTALL.menu, icons: ["menu", "add", "check"] },
};

export function InstallSheet({ onClose }: { onClose: () => void }) {
  const [way, setWay] = useState<InstallWay>(() => installWay());
  const [copied, setCopied] = useState(false);
  useEffect(() => onInstallChange(() => setWay(installWay())), []);

  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === "accepted") {
      audio.play("levelup");
      haptic("success");
      emit({ type: "say", text: INSTALL.done.text, mood: INSTALL.done.mood, priority: 2 });
      onClose();
    } else if (outcome === "unavailable") setWay(installWay());
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopied(true);
    } catch {
      /* Presse-papiers refusé : le joueur copiera l'adresse à la main. */
    }
  };

  const later = () => {
    snoozeInstall();
    onClose();
  };

  const steps = STEPS[way];
  return (
    <FeelSheet label={INSTALL.title} onClose={onClose}>
      <div className="feel-sheet-head feel-scope">
        <Jetable mood={way === "installed" ? "content" : "neutre"} size={76} sticker follow={false} simple label="" />
        <h2 className="feel-sheet-title">{INSTALL.title}</h2>
      </div>
      {way === "installed" ? (
        <p className="feel-voice">{INSTALL.installed}</p>
      ) : (
        <>
          <p className="feel-voice">{way === "in-app" ? INSTALL.inApp : way === "desktop" ? INSTALL.desktop : INSTALL.pitch.text}</p>
          {way === "prompt" && (
            <HapticZone block>
              <button type="button" className="feel-cta" data-sound="tap.primary" onClick={install}>
                {INSTALL.go}
              </button>
            </HapticZone>
          )}
          {steps && (
            <ol className="feel-steps">
              {steps.lines.map((line, i) => (
                <li key={line}>
                  <span>{line}</span>
                  {ICONS[steps.icons[i]]}
                </li>
              ))}
            </ol>
          )}
          {way === "in-app" && (
            <button type="button" className="feel-cta" data-sound="tap.primary" onClick={copy}>
              {copied ? INSTALL.copied : INSTALL.copy}
            </button>
          )}
          <button type="button" className="feel-link" onClick={later}>
            {INSTALL.later}
          </button>
        </>
      )}
    </FeelSheet>
  );
}
