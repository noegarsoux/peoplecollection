"use client";
import { useRef, useState } from "react";
import { Jetable, MOODS, type JetableHandle, type Mood } from "../jetable/Jetable";

export function Lab() {
  const [mood, setMood] = useState<Mood>("blase");
  const j = useRef<JetableHandle>(null);
  return (
    <main style={{ display: "grid", gap: 24 }}>
      <h1>Labo</h1>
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
        <div style={{ background: "#ff3b2f", padding: 20, borderRadius: 18 }}><Jetable mood={mood} size={120} sticker /></div>
      </div>
      <div className="row">
        {MOODS.map((m) => <button key={m.id} className="chip" aria-pressed={mood === m.id} onClick={() => setMood(m.id)}>{m.label}</button>)}
        <button className="btn small" id="flash" onClick={() => j.current?.flash()}>Flash</button>
        <button className="btn small" id="shoot" onClick={() => j.current?.shoot()}>Photo</button>
        <button className="btn small" onClick={() => j.current?.hop()}>Saut</button>
      </div>
    </main>
  );
}
