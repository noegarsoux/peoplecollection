"use client";
import { Jetable } from "../jetable/Jetable";
import { SEUIL } from "../jetable/lines.ts";
import { HapticZone } from "../ui/HapticZone";

export function Seuil({ onStart, onLogin }: { onStart: () => void; onLogin: () => void }) {
  return (
    <div className="pl-step pl-seuil">
      {/* La têtière : le titre du journal et sa ligne de date, comme sur la une de l'application. */}
      <header className="pl-masthead">
        <h1 className="pl-brand" aria-label="People Collection">
          <b aria-hidden="true">People</b>
          <i aria-hidden="true">collection</i>
        </h1>
        <p className="pl-dateline pl-mono">
          <span>{SEUIL.edition[0]}</span>
          <span>{SEUIL.edition[1]}</span>
        </p>
      </header>
      <div className="pl-une">
        <p className="pl-kicker">{SEUIL.kicker}</p>
        <p className="pl-headline">{SEUIL.headline}</p>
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
