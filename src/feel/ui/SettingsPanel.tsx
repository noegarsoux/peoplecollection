"use client";
/**
 * Les réglages des sensations : son, vibrations, animations, commentaires de Jetable.
 *
 * Le panneau n'a pas de cadre : il se pose aussi bien dans la fenêtre du module (ouverte en touchant Jetable)
 * que dans un écran de l'application, par exemple la section Réglages du QG :
 *
 *   import { SettingsPanel } from "@/src/feel";
 *   <SettingsPanel />
 *
 * Il prend les couleurs de l'application (--ink, --bg, --line, --muted) et suit le mode clair ou sombre.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { audio } from "../audio/engine.ts";
import { emit } from "../bus.ts";
import { fontVars } from "../fonts.ts";
import { canSwitchHaptic, canVibrate, haptic } from "../haptics.ts";
import { REGLAGES } from "../jetable/lines.ts";
import { isStandalone } from "../pwa/install.ts";
import { prefs, type MotionPref } from "../settings.ts";
import "./chrome.css";
import { HapticZone } from "./HapticZone";

function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <HapticZone>
      <button type="button" role="switch" className="feel-switch" aria-checked={on} aria-label={label} disabled={disabled} data-sound={on ? "toggle.off" : "toggle.on"} data-haptic="select" onClick={() => onChange(!on)} />
    </HapticZone>
  );
}

const MOTIONS: { id: MotionPref; label: string }[] = [
  { id: "auto", label: REGLAGES.motionAuto },
  { id: "full", label: REGLAGES.motionFull },
  { id: "reduced", label: REGLAGES.motionReduced },
];

export interface SettingsPanelProps {
  /** Appelé avant d'ouvrir un autre écran (tutoriel, installation) : pour fermer la fenêtre qui contient le panneau. */
  onLeave?: () => void;
  /** Masque les liens du bas (tutoriel, installation, labo). */
  bare?: boolean;
}

export function SettingsPanel({ onLeave, bare }: SettingsPanelProps) {
  const p = useSyncExternalStore(prefs.subscribe, prefs.get, prefs.server);
  // Ce que le téléphone sait faire n'est connu qu'une fois dans le navigateur.
  const [device, setDevice] = useState({ vibrate: true, ios: false, standalone: false, ready: false });
  useEffect(() => setDevice({ vibrate: canVibrate(), ios: canSwitchHaptic(), standalone: isStandalone(), ready: true }), []);
  const canHaptic = device.vibrate || device.ios;
  const leave = (open: "tutorial" | "install") => {
    onLeave?.();
    emit({ type: "ui", open });
  };

  return (
    <div className={`feel-set feel-scope ${fontVars}`}>
      <div className="feel-set-row">
        <span className="feel-set-name">{REGLAGES.sound}</span>
        <Switch
          on={p.sound}
          label={REGLAGES.sound}
          onChange={(v) => {
            prefs.set({ sound: v });
            if (v) {
              audio.configure({ enabled: true });
              audio.unlock();
            }
          }}
        />
        <div className="feel-range feel-set-wide">
          <span className="feel-label">{REGLAGES.volume}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(p.volume * 100)}
            disabled={!p.sound}
            aria-label={REGLAGES.volume}
            style={{ ["--v" as string]: `${Math.round(p.volume * 100)}%` }}
            onChange={(e) => prefs.set({ volume: Number(e.target.value) / 100 })}
            onPointerUp={() => audio.play("coin")}
            onKeyUp={() => audio.play("coin")}
          />
          <button type="button" className="feel-mini" disabled={!p.sound} data-sound="reveal.final" data-haptic="success">
            {REGLAGES.test}
          </button>
        </div>
      </div>

      <div className="feel-set-row">
        <span className="feel-set-name">{REGLAGES.haptics}</span>
        <Switch
          on={p.haptics && canHaptic}
          disabled={device.ready && !canHaptic}
          label={REGLAGES.haptics}
          onChange={(v) => {
            prefs.set({ haptics: v });
            if (v) window.setTimeout(() => haptic("success"), 30);
          }}
        />
        {device.ready && !device.vibrate && <p className="feel-set-help">{device.ios ? REGLAGES.hapticsNoteIOS : REGLAGES.hapticsNoteNone}</p>}
      </div>

      <div className="feel-set-row">
        <span className="feel-set-name feel-set-wide">{REGLAGES.motion}</span>
        <div className="feel-seg feel-set-wide" role="group" aria-label={REGLAGES.motion}>
          {MOTIONS.map((m) => (
            <button key={m.id} type="button" aria-pressed={p.motion === m.id} data-sound="select" data-haptic="select" onClick={() => prefs.set({ motion: m.id })}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="feel-set-row">
        <span className="feel-set-name">{REGLAGES.jetable}</span>
        <Switch on={p.jetable} label={REGLAGES.jetable} onChange={(v) => prefs.set({ jetable: v })} />
        <p className="feel-set-help">{REGLAGES.jetableHelp}</p>
      </div>

      {!bare && (
        <div className="feel-set-actions">
          <button type="button" className="feel-action" onClick={() => leave("tutorial")}>
            {REGLAGES.replay}
          </button>
          {device.ready && !device.standalone && (
            <button type="button" className="feel-action" onClick={() => leave("install")}>
              {REGLAGES.install}
            </button>
          )}
          <a className="feel-action" href="/lab/sensations">
            {REGLAGES.lab}
          </a>
        </div>
      )}
    </div>
  );
}
