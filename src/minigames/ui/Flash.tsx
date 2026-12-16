"use client";
/** Flash : duel de réflexes à deux sur un seul téléphone. Chacun sa moitié d'écran, on tape quand la carte respecte la consigne. */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { TYPE_INFO, rarityOf } from "@/lib/game";
import { MINIGAMES as C } from "../config";
import { DUEL, fill } from "../copy";
import { buildSequence, pickRule, ruleId, ruleLabel, slotMs } from "../engine/flash";
import type { FlashRule, FlashSlot } from "../engine/flash";
import { STAT_LABEL, statValue } from "../engine/pool";
import type { Card, PublicCard } from "../types";
import { randomOf } from "../util";
import { DuelEnd, DuelSetup } from "./duel";
import type { DuelPlayers } from "./duel";
import { fx } from "./fx";
import { Btn, Notice, Screen, useRoom } from "./room";
import g from "./games.module.css";

type Phase = "setup" | "count" | "play" | "pause" | "end" | "impossible";

/** L'état vivant de la partie : hors de React, parce que les chronos et les doigts vont plus vite que les rendus. */
type Engine = {
  cards: Card[];
  rand: () => number;
  used: Set<string>;
  rule: FlashRule | null;
  seq: FlashSlot[];
  at: number;
  /** Cartes montrées depuis le début : le défilement accélère. */
  shown: number;
  ruleScore: number;
  score: [number, number];
  slot: FlashSlot | null;
  /** Une frappe est attendue. */
  open: boolean;
  timer: ReturnType<typeof setTimeout> | null;
};

const cfg = C.duel.reflex;

function FlashCard({ card, rule }: { card: PublicCard; rule: FlashRule }) {
  const stat = rule.kind === "stat" ? rule.stat : "power";
  const style: CSSProperties = { ["--type" as string]: TYPE_INFO[card.type]?.color ?? "#888" };
  return (
    <span className={g.flashCard} style={style} data-holo={card.holo ? "" : undefined}>
      <span className={g.flashPhoto} style={card.photo ? { backgroundImage: `url("${card.photo}")` } : undefined} />
      <span className={g.flashText}>
        <b>{card.nickname}</b>
        <span>
          <i />
          {card.type} · {rarityOf(card.rarity).label}
          {card.holo ? " · holo" : ""}
        </span>
        <strong>
          {STAT_LABEL[stat]} {statValue(card, stat)}
        </strong>
      </span>
    </span>
  );
}

export default function Flash() {
  const room = useRoom();
  const [players, setPlayers] = useState<DuelPlayers | null>(null);
  const [phase, setPhase] = useState<Phase>("setup");
  const [rule, setRule] = useState<FlashRule | null>(null);
  const [slot, setSlot] = useState<FlashSlot | null>(null);
  const [beat, setBeat] = useState(0);
  const [score, setScore] = useState<[number, number]>([0, 0]);
  const [count, setCount] = useState(3);
  const [flash, setFlash] = useState<{ to: 0 | 1; ok: boolean; text: string } | null>(null);
  const eng = useRef<Engine | null>(null);
  const names = useRef<[string, string]>(["", ""]);

  useEffect(
    () => () => {
      if (eng.current?.timer) clearTimeout(eng.current.timer);
    },
    [],
  );

  function later(fn: () => void, ms: number) {
    const e = eng.current!;
    if (e.timer) clearTimeout(e.timer);
    e.timer = setTimeout(fn, ms);
  }

  function showNext() {
    const e = eng.current!;
    if (e.at >= e.seq.length) {
      e.seq = buildSequence(e.cards, e.rule!, e.rand);
      e.at = 0;
    }
    const next = e.seq[e.at++];
    if (!next) return setPhase("impossible");
    e.slot = next;
    e.open = true;
    setSlot(next);
    setBeat((n) => n + 1);
    setPhase("play");
    later(showNext, slotMs(e.shown++));
  }

  function newRule() {
    const e = eng.current!;
    let next = pickRule(e.cards, e.rand, e.used);
    let seq = buildSequence(e.cards, next, e.rand);
    for (let i = 0; i < 6 && !seq.length; i++) {
      next = pickRule(e.cards, e.rand);
      seq = buildSequence(e.cards, next, e.rand);
    }
    if (!seq.length) return setPhase("impossible");
    e.used.add(ruleId(next));
    e.rule = next;
    e.seq = seq;
    e.at = 0;
    e.ruleScore = 0;
    e.slot = null;
    e.open = false;
    setRule(next);
    setSlot(null);
    setPhase("count");
    const step = (n: number) => {
      setCount(n);
      if (n === 0) return showNext();
      fx.tick();
      later(() => step(n - 1), 800);
    };
    step(3);
  }

  function begin(next: DuelPlayers) {
    if (eng.current?.timer) clearTimeout(eng.current.timer);
    names.current = [next[0].name, next[1].name];
    eng.current = { cards: room.cards as unknown as Card[], rand: randomOf(Math.floor(Math.random() * 2 ** 31) || 1), used: new Set(), rule: null, seq: [], at: 0, shown: 0, ruleScore: 0, score: [0, 0], slot: null, open: false, timer: null };
    setPlayers(next);
    setScore([0, 0]);
    setFlash(null);
    newRule();
  }

  function tap(p: 0 | 1) {
    const e = eng.current;
    if (!e || !e.open || !e.slot) return;
    e.open = false;
    if (e.timer) clearTimeout(e.timer);
    const ok = e.slot.match;
    const to = (ok ? p : 1 - p) as 0 | 1;
    e.score[to]++;
    e.ruleScore++;
    setScore([e.score[0], e.score[1]]);
    setFlash({ to, ok, text: fill(ok ? DUEL.flash.point : DUEL.flash.early, { name: names.current[p] }) });
    setPhase("pause");
    if (ok) fx.good();
    else fx.bad();
    later(() => {
      setFlash(null);
      if (Math.max(e.score[0], e.score[1]) >= cfg.target) setPhase("end");
      else if (e.ruleScore >= cfg.pointsPerRule) newRule();
      else showNext();
    }, 1500);
  }

  if (!players || phase === "setup")
    return (
      <DuelSetup
        game="flash"
        onStart={begin}
        rules={
          <>
            <li>Une consigne s'affiche, puis les cartes du groupe défilent, de plus en plus vite.</li>
            <li>La carte respecte la consigne ? Le premier qui tape sa moitié d'écran marque le point.</li>
            <li>Taper sur une mauvaise carte donne le point à l'adversaire.</li>
            <li>
              La consigne change tous les {cfg.pointsPerRule} points. Premier à {cfg.target}.
            </li>
          </>
        }
      />
    );

  if (phase === "impossible")
    return (
      <Screen title="Flash" kicker="Deux joueurs, un téléphone">
        <Notice>
          <p>Les cartes du groupe se ressemblent trop pour tirer une consigne. Quelques photos de plus et ça repart.</p>
          <div className={g.row}>
            <Btn onClick={() => room.go("/")}>Retour à la salle</Btn>
          </div>
        </Notice>
      </Screen>
    );

  if (phase === "end") return <DuelEnd game="flash" players={players} score={score} onRematch={() => begin(players)} />;

  const card = slot ? room.byId.get(slot.cardId) : null;
  const half = (p: 0 | 1) => (
    <button
      type="button"
      className={g.flashHalf}
      data-flip={p === 1 ? "" : undefined}
      data-state={flash ? (flash.to === p ? "point" : "lost") : undefined}
      onPointerDown={(e) => {
        e.preventDefault();
        tap(p);
      }}
      onClick={(e) => {
        // Clavier ou lecteur d'écran : pas de pointeur, mais le coup compte.
        if (e.detail === 0) tap(p);
      }}
      aria-label={`${players[p].name} : taper`}
    >
      <span className={g.flashStage}>
        {phase === "count" && <span className={g.flashCount}>{count > 0 ? count : ""}</span>}
        {phase === "play" && card && rule && <FlashCard key={beat} card={card} rule={rule} />}
        {phase === "pause" && flash && <span className={g.flashMsg}>{flash.text}</span>}
      </span>
      <span className={g.flashRule}>{rule ? ruleLabel(rule) : ""}</span>
      <span className={g.flashFoot}>
        <small>{players[p].name}</small>
        <b>{score[p]}</b>
        <em>Tape ici</em>
      </span>
    </button>
  );

  return (
    <div className={g.board} data-game="flash">
      {half(1)}
      <button type="button" className={g.boardQuit} data-mid="" onClick={() => room.go("/")} aria-label="Quitter le duel">
        Quitter
      </button>
      {half(0)}
    </div>
  );
}
