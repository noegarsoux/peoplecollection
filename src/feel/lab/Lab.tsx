"use client";
import { useRef, useState } from "react";
import { Jetable, MOODS, type JetableHandle, type Mood } from "../jetable/Jetable";
import { ART_COLORS, RUE, SUBJECTS, photoOf } from "../onboarding/art.ts";

const lit = Object.fromEntries(Object.entries(ART_COLORS).map(([k, v]) => [`--c-${k}`, v]));
const dark = Object.fromEntries(Object.keys(ART_COLORS).map((k) => [`--c-${k}`, "#0b0505"]));

export function Lab() {
  const [mood, setMood] = useState<Mood>("blase");
  const j = useRef<JetableHandle>(null);
  return (
    <main style={{ display: "grid", gap: 24 }}>
      <h1>Labo</h1>
      <div id="art" style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end", background: "#140a0a", padding: 16 }}>
        {(["figurant", "livreur"] as const).map((id) => (
          <div key={id} style={{ position: "relative", width: 400, height: 300 }}>
            <svg viewBox="0 0 400 300" width={400} height={300} dangerouslySetInnerHTML={{ __html: RUE }} />
            <svg viewBox={`0 0 ${SUBJECTS[id].w} ${SUBJECTS[id].h}`} style={{ position: "absolute", left: 60, bottom: 40, height: 150, ...(dark as any) }} dangerouslySetInnerHTML={{ __html: SUBJECTS[id].art }} />
            <svg viewBox={`0 0 ${SUBJECTS[id].w} ${SUBJECTS[id].h}`} style={{ position: "absolute", left: 230, bottom: 40, height: 150, ...(lit as any) }} dangerouslySetInnerHTML={{ __html: SUBJECTS[id].art }} />
          </div>
        ))}
        <img src={photoOf("figurant")} width={220} height={220} alt="" />
        <img src={photoOf("livreur")} width={220} height={220} alt="" />
      </div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "end" }}>
        {MOODS.map((m) => (
          <figure key={m.id} style={{ margin: 0, textAlign: "center" }}>
            <Jetable mood={m.id} size={150} follow={false} />
            <figcaption className="small muted">{m.label}</figcaption>
          </figure>
        ))}
      </div>
      <div style={{ display: "flex", gap: 24, alignItems: "end", background: "#140a0a", padding: 24, borderRadius: 18 }}>
        <Jetable ref={j} mood={mood} size={260} sticker />
        <Jetable mood={mood} size={96} sticker />
        <Jetable mood={mood} size={56} sticker />
        <Jetable mood={mood} size={36} sticker />
      </div>
      <div className="row">
        {MOODS.map((m) => <button key={m.id} className="chip" aria-pressed={mood === m.id} onClick={() => setMood(m.id)}>{m.label}</button>)}
        <button className="btn small" id="flash" onClick={() => j.current?.flash()}>Flash</button>
        <button className="btn small" id="shoot" onClick={() => j.current?.shoot()}>Photo</button>
      </div>
    </main>
  );
}
