"use client";
import { useMemo, useState } from "react";
import { CardReveal } from "../CardReveal";
import { PersonCard } from "../PersonCard";
import { cardFonts } from "../fonts";
import { Spark } from "../glyphs";
import { RARITY, RARITY_ORDER } from "../rarity";
import type { CardView, Rarity } from "../types";
import { enableGyro } from "../useTilt";
import { SAMPLES } from "./samples";
import s from "./CardLab.module.css";

/** Atelier des cartes : tout le système visuel sur une page, hors du jeu. */
export function CardLab() {
  const [photo, setPhoto] = useState<string | null>(null);
  const [pick, setPick] = useState<Rarity>("legendaire");
  const [run, setRun] = useState(0);
  const [sound, setSound] = useState(true);
  const [gyro, setGyro] = useState<null | boolean>(null);

  const cards = useMemo<CardView[]>(() => SAMPLES.map((c) => (photo ? { ...c, photoUrl: photo } : c)), [photo]);
  const byRarity = (r: Rarity) => cards.find((c) => c.rarity === r)!;

  return (
    <div className={`${s.page} ${cardFonts}`}>
      <header className={s.hero}>
        <div className={s.heroText}>
          <p className={s.kicker}>
            <Spark /> Atelier des cartes
          </p>
          <h1 className={s.title}>
            People <i>collection</i>
          </h1>
          <p className={s.lead}>
            Six matières, du papier mat au noir prismatique. Bouge la souris, pose le doigt ou incline ton téléphone : la lumière suit.
          </p>
          <div className={s.actions}>
            <label className={s.btn}>
              Essayer avec ma photo
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPhoto(URL.createObjectURL(f));
                }}
              />
            </label>
            <button className={s.btnGhost} onClick={async () => setGyro(await enableGyro())}>
              {gyro == null ? "Activer le gyroscope" : gyro ? "Gyroscope actif" : "Gyroscope refusé"}
            </button>
            {photo && (
              <button className={s.btnGhost} onClick={() => setPhoto(null)}>
                Retirer ma photo
              </button>
            )}
          </div>
          <p className={s.note}>La photo reste dans ton navigateur, rien n'est envoyé.</p>
        </div>
        <div className={s.heroCard}>
          <PersonCard card={byRarity("mythique")} tilt="full" idle />
        </div>
      </header>

      <section className={s.section}>
        <h2 className={s.h2}>
          <span>01</span> Les six raretés
        </h2>
        <div className={s.tiers}>
          {RARITY_ORDER.map((r, i) => (
            <figure key={r} className={s.tierItem}>
              <PersonCard card={byRarity(r)} tilt="full" />
              <figcaption>
                <b style={{ color: RARITY[r].color }}>
                  {String(i + 1).padStart(2, "0")} · {RARITY[r].label}
                </b>
                <span>{RARITY[r].material}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>
          <span>02</span> La révélation
        </h2>
        <p className={s.p}>
          La carte arrive de dos. L'aura grimpe les raretés une à une, de plus en plus lentement, puis le flash part et la carte se retourne.
        </p>
        <div className={s.chips}>
          {RARITY_ORDER.map((r) => (
            <button
              key={r}
              className={s.chip}
              aria-pressed={pick === r}
              style={{ ["--c" as string]: RARITY[r].color }}
              onClick={() => {
                setPick(r);
                setRun((n) => n + 1);
              }}
            >
              {RARITY[r].label}
            </button>
          ))}
          <button className={s.chip} aria-pressed={sound} onClick={() => setSound((v) => !v)}>
            Son {sound ? "activé" : "coupé"}
          </button>
          <button className={s.chip} onClick={() => setRun((n) => n + 1)}>
            Rejouer
          </button>
        </div>
        <div className={s.revealBox}>
          <CardReveal key={`${pick}-${run}`} card={byRarity(pick)} width={300} sound={sound} />
        </div>
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>
          <span>03</span> Version holo
        </h2>
        <p className={s.p}>N'importe quelle carte peut sortir en holo : une nappe prismatique couvre alors toute la carte, quelle que soit sa rareté.</p>
        <div className={s.pair}>
          {(["commune", "rare", "epique"] as Rarity[]).map((r) => (
            <PersonCard key={r} card={{ ...byRarity(r), holo: true }} tilt="full" />
          ))}
        </div>
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>
          <span>04</span> Dans une grille
        </h2>
        <p className={s.p}>Sous 230 px de large, la carte passe seule en version compacte : nom, PV, photo, titre, stats et rareté.</p>
        <div className={s.grid}>
          {cards.map((c) => (
            <PersonCard key={c.id} card={c} tilt="hover" />
          ))}
          <PersonCard card={{ ...byRarity("rare"), id: "h", photoUrl: null, photoHidden: true }} tilt="hover" />
          <PersonCard card={byRarity("commune")} tilt="hover" flipped />
        </div>
      </section>
    </div>
  );
}
