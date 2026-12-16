"use client";
import type { CSSProperties } from "react";
import { cardFonts } from "./fonts";
import { Glyph, Spark, glyphFor } from "./glyphs";
import { RARITY, rarityRank } from "./rarity";
import type { CardView } from "./types";
import { type TiltMode, useTilt } from "./useTilt";
import s from "./PersonCard.module.css";

export interface PersonCardProps {
  card: CardView;
  /** none : figée. hover : souris seulement (grilles). full : souris, doigt et gyroscope. */
  tilt?: TiltMode;
  /** Mouvement lent quand personne ne touche la carte (vitrine, révélation). */
  idle?: boolean;
  /** Montre le dos. */
  flipped?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Une carte. Elle prend la largeur de son parent et tout s'y adapte :
 * sous 230 px elle passe seule en version compacte (grilles), au-dessus elle affiche tout.
 */
export function PersonCard({ card, tilt = "hover", idle = false, flipped = false, className, style }: PersonCardProps) {
  const spec = RARITY[card.rarity] ?? RARITY.commune;
  const rank = rarityRank(card.rarity);
  const ref = useTilt<HTMLDivElement>({ mode: tilt, idle, rest: tilt === "full" ? 0.25 : 0.4 });
  const glyph = glyphFor(card.type.label, card.type.glyph);
  const abilities = card.abilities.slice(0, 3);
  const long = card.name.length > 11;

  return (
    <div
      ref={ref}
      className={`${s.root} ${cardFonts}${className ? ` ${className}` : ""}`}
      data-r={card.rarity}
      data-holo={card.holo ? "true" : undefined}
      data-full={spec.fullArt ? "true" : undefined}
      data-flipped={flipped ? "true" : undefined}
      data-tilt={tilt}
      style={{ ["--type" as string]: card.type.color, ["--tier" as string]: spec.color, ...style }}
    >
      <div className={s.scene}>
        <div className={s.shadow} />
        <div className={s.flipper}>
          <div className={s.tilt}>
            <div className={`${s.face} ${s.front}`}>
              <div className={s.stock} />
              <div className={s.inner}>
                <header className={s.head}>
                  <span className={s.chip} title={card.type.label}>
                    <Glyph name={glyph} />
                  </span>
                  <span className={s.name} data-long={long ? "true" : undefined}>
                    {card.name}
                  </span>
                  <span className={s.hp}>
                    <b>{card.hp}</b>
                    <i>PV</i>
                  </span>
                </header>

                <div className={s.photo}>
                  {card.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className={s.img} src={card.photoUrl} alt="" draggable={false} loading="lazy" />
                  ) : (
                    <div className={s.noPhoto}>
                      <Spark />
                      <span>{card.photoHidden ? "Photo masquée" : "Sans photo"}</span>
                    </div>
                  )}
                  <div className={s.foil} />
                  <div className={s.glitter} />
                  <div className={s.photoEdge} />
                  {card.level != null && (
                    <span className={s.level}>
                      NIV<b>{card.level}</b>
                    </span>
                  )}
                </div>

                <div className={s.body}>
                  <div className={s.meta}>
                    <span className={s.tier}>
                      <span className={s.pips} aria-hidden="true">
                        {Array.from({ length: rank + 1 }, (_, i) => (
                          <Spark key={i} />
                        ))}
                      </span>
                      {spec.label}
                      {card.holo && <em className={s.holoTag}>Holo</em>}
                    </span>
                    <span className={s.kind}>{card.type.label}</span>
                  </div>

                  {card.epithet && <p className={s.epithet}>{card.epithet}</p>}

                  {abilities.length > 0 && (
                    <ul className={s.abilities} data-n={abilities.length}>
                      {abilities.map((a, i) => (
                        <li key={i}>
                          <div className={s.abilityHead}>
                            <span className={s.cost} aria-label={a.cooldown ? `Tous les ${a.cooldown} tours` : "De base"}>
                              {Array.from({ length: Math.max(1, Math.min(4, a.cooldown || 0)) }, (_, j) => (
                                <i key={j} data-base={a.cooldown ? undefined : "true"} />
                              ))}
                            </span>
                            <b>{a.name}</b>
                            {a.tag && <span className={s.abilityTag}>{a.tag}</span>}
                          </div>
                          {a.text && <p>{a.text}</p>}
                        </li>
                      ))}
                    </ul>
                  )}

                  {card.flavor && <p className={s.flavor}>{card.flavor}</p>}

                  <div className={s.stats}>
                    {card.stats.map((st) => (
                      <div key={st.key} className={s.stat}>
                        <span>{st.label}</span>
                        <b>{st.value}</b>
                        <i style={{ ["--fill" as string]: Math.min(1, st.value / (st.max || 100)) }} />
                      </div>
                    ))}
                  </div>

                  <footer className={s.foot}>
                    <span>{card.serial != null ? `N° ${String(card.serial).padStart(3, "0")}` : "N° ———"}</span>
                    {card.flavor && <q>{card.flavor}</q>}
                    <span className={s.mark}>
                      People
                      <Spark />
                    </span>
                  </footer>
                </div>
              </div>
              <div className={s.holoAll} />
              <div className={s.sheen} />
              <div className={s.glare} />
            </div>

            <div className={`${s.face} ${s.back}`}>
              <CardBackArt />
              <div className={s.backFoil} />
              <div className={s.glare} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Le dos commun à toutes les cartes : un viseur, et l'éclat du flash au centre. */
export function CardBackArt() {
  return (
    <div className={s.backArt}>
      <div className={s.backRings} />
      <span className={`${s.corner} ${s.tl}`} />
      <span className={`${s.corner} ${s.tr}`} />
      <span className={`${s.corner} ${s.bl}`} />
      <span className={`${s.corner} ${s.br}`} />
      <Spark className={s.backSpark} />
      <div className={s.backWord}>
        <b>People</b>
        <i>collection</i>
      </div>
    </div>
  );
}
