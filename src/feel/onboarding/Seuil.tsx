"use client";
import { Jetable } from "../jetable/Jetable";
import { SEUIL } from "../jetable/lines.ts";
import { HapticZone } from "../ui/HapticZone";

export function Seuil({ onStart, onLogin }: { onStart: () => void; onLogin: () => void }) {
  return (
    <div className="pl-step pl-seuil">
      <div className="pl-lockup">
        <h1 className="pl-logo" aria-label="People Collection">
          <span aria-hidden="true">People</span>
          <span aria-hidden="true">Collection</span>
        </h1>
        <p className="pl-tagline">{SEUIL.tagline}</p>
      </div>
      <div className="pl-sleeper">
        <span className="pl-zzz" aria-hidden="true">
          <i>z</i>
          <i>z</i>
          <i>z</i>
        </span>
        <Jetable mood="dort" size={208} sticker follow={false} label="Jetable, un appareil photo jetable, endormi" />
      </div>
      <div className="pl-actions">
        <HapticZone block>
          <button type="button" className="pl-cta" data-sound="none" onClick={onStart}>
            {SEUIL.start}
          </button>
        </HapticZone>
        <button type="button" className="pl-link" onClick={onLogin}>
          {SEUIL.login}
        </button>
        <p className="pl-hint">{SEUIL.hint}</p>
      </div>
    </div>
  );
}
