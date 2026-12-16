"use client";
/**
 * Retransmission d'un combat. Rien n'est téléchargé : le navigateur rejoue le combat à partir des
 * deux équipes et de la graine, exactement comme le serveur l'a joué.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { RING, fill } from "../copy";
import { fight } from "../engine/fight";
import type { Side } from "../types";
import { fx } from "./fx";
import { Btn, Tag, Thumb, Voice } from "./room";
import g from "./games.module.css";

const SPEEDS = [1, 2, 4];

export default function Replay({
  sides,
  seed,
  winner,
  title,
  budgetMs,
  closeLabel = "Continuer",
  autoCloseMs,
  onClose,
}: {
  sides: [Side, Side];
  seed: number;
  /** Vainqueur annoncé par le serveur (fait foi). */
  winner?: 0 | 1;
  title?: string;
  /** Durée visée pour tout le combat (retransmission d'un tournoi). */
  budgetMs?: number;
  closeLabel?: string;
  /** Referme tout seul l'écran de fin après ce délai (direct d'un tournoi : le match suivant attend). */
  autoCloseMs?: number;
  onClose: (winner: 0 | 1) => void;
}) {
  const result = useMemo(() => fight(sides[0].cards, sides[1].cards, seed), [sides, seed]);
  const final = winner ?? result.winner;
  const total = result.events.length;
  const [at, setAt] = useState(-1);
  const [speed, setSpeed] = useState(0);
  const done = at >= total - 1;
  const base = budgetMs ? Math.min(800, Math.max(110, budgetMs / Math.max(1, total))) : 800;

  useEffect(() => {
    fx.bell();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
    };
  }, []);

  useEffect(() => {
    if (done) return;
    const id = setTimeout(() => setAt((n) => n + 1), at < 0 ? 1100 : base / SPEEDS[speed]);
    return () => clearTimeout(id);
  }, [at, done, base, speed]);

  useEffect(() => {
    if (at < 0) return;
    if (done) fx.bell();
    else if (result.events[at]?.target) fx.hit();
  }, [at, done, result]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!done || !autoCloseMs) return;
    const id = setTimeout(() => close.current(final), autoCloseMs);
    return () => clearTimeout(id);
  }, [done, autoCloseMs, final]);

  const ev = at >= 0 ? result.events[Math.min(at, total - 1)] : null;
  const recent = at >= 0 ? result.events.slice(Math.max(0, at - 2), at + 1) : [];
  const maxHp = useMemo(() => Object.fromEntries(result.fighters.map((f) => [f.key, f.maxHp])), [result]);

  const team = (side: 0 | 1) => (
    <div className={g.rpTeam} data-corner={side} data-won={done && final === side ? "" : undefined} data-lost={done && final !== side ? "" : undefined}>
      <b className={g.rpLabel}>{sides[side].label}</b>
      <div className={g.rpFighters}>
        {sides[side].cards.map((card, i) => {
          const key = `${side}-${i}`;
          const hp = ev ? (ev.hp[key] ?? 0) : maxHp[key];
          const ko = hp <= 0;
          return (
            <div key={key} className={g.rpFighter} data-ko={ko ? "" : undefined} data-acting={ev?.actor === key && !ko ? "" : undefined} data-hit={ev?.target === key ? "" : undefined}>
              <Thumb card={card} size={46} dim={ko} />
              <span className={g.rpName}>{card.nickname}</span>
              <span className={g.rpHp} role="img" aria-label={`${hp} PV sur ${maxHp[key]}`}>
                <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, hp / (maxHp[key] || 1)))})` }} />
              </span>
              <span className={g.rpHpText}>{ko ? "K.O." : hp}</span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={g.replay} role="dialog" aria-modal="true" aria-label={title ?? "Retransmission du combat"}>
      <div className={g.rpIn}>
        <header className={g.rpTop}>
          <Tag tone="red">{done ? "Terminé" : at < 0 ? "Coup d'envoi" : `Tour ${ev?.round ?? 1}`}</Tag>
          {title && <b>{title}</b>}
        </header>

        {team(0)}
        <div className={g.rpVs}>contre</div>
        {team(1)}

        {done ? (
          <div className={g.rpEnd}>
            <h2>{sides[final].label}</h2>
            <Voice>{fill(RING.speakerWin[seed % RING.speakerWin.length], { winner: sides[final].label })}</Voice>
            <Btn block onClick={() => onClose(final)}>
              {closeLabel}
            </Btn>
          </div>
        ) : (
          <>
            <ol className={g.rpLog} aria-live="polite">
              {at < 0 && <li data-last="">Les équipes montent sur le ring.</li>}
              {recent.map((e, i) => (
                <li key={at - (recent.length - 1 - i)} data-last={i === recent.length - 1 ? "" : undefined}>
                  {e.text}
                </li>
              ))}
            </ol>
            <div className={g.rpControls}>
              <Btn kind="ghost" small onClick={() => setSpeed((n) => (n + 1) % SPEEDS.length)}>
                Vitesse ×{SPEEDS[speed]}
              </Btn>
              <Btn kind="ghost" small onClick={() => setAt(total - 1)}>
                Passer
              </Btn>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
