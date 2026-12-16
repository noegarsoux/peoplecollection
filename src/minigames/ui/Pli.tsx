"use client";
/** Le Pli : duel de cartes à deux sur un seul téléphone, posé à plat entre les deux joueurs. */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { TYPE_INFO } from "@/lib/game";
import { MINIGAMES as C } from "../config";
import { DUEL, fill } from "../copy";
import { dealPli, newPli, playPli } from "../engine/pli";
import type { PliState, PliTrick } from "../engine/pli";
import { CARD_STATS, STAT_LABEL, statValue } from "../engine/pool";
import type { Card, PublicCard } from "../types";
import { DuelEnd, DuelSetup } from "./duel";
import type { DuelPlayers } from "./duel";
import { fx } from "./fx";
import { useRoom } from "./room";
import g from "./games.module.css";

/** Temps laissé pour lire le résultat d'un pli avant le suivant. */
const SHOW_MS = 2200;

function MiniCard({ card, stat, big }: { card: PublicCard; stat: string; big?: boolean }) {
  const style: CSSProperties = { ["--type" as string]: TYPE_INFO[card.type]?.color ?? "#888" };
  return (
    <span className={g.mini} data-big={big ? "" : undefined} style={style}>
      <span className={g.miniPhoto} style={card.photo ? { backgroundImage: `url("${card.photo}")` } : undefined} />
      <b>{card.nickname}</b>
      <span className={g.miniStats}>
        {CARD_STATS.map((s) => (
          <span key={s} data-on={s === stat ? "" : undefined}>
            <i>{STAT_LABEL[s]}</i>
            {statValue(card, s)}
          </span>
        ))}
      </span>
    </span>
  );
}

export default function Pli() {
  const room = useRoom();
  const [players, setPlayers] = useState<DuelPlayers | null>(null);
  const [game, setGame] = useState<PliState | null>(null);
  const [showing, setShowing] = useState<PliTrick | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  function begin(next: DuelPlayers) {
    const seed = Math.floor(Math.random() * 2 ** 31) || 1;
    setPlayers(next);
    setShowing(null);
    setGame(newPli(dealPli(room.cards as unknown as Card[], seed), seed));
  }

  function play(player: 0 | 1, cardId: string) {
    if (!game || showing || game.turn !== player) return;
    const next = playPli(game, player, cardId, (id) => room.byId.get(id));
    if (next === game) return;
    fx.tap();
    setGame(next);
    if (next.history.length === game.history.length) return;
    // Le pli est complet : on laisse le résultat à l'écran avant de passer au suivant.
    const trick = next.history[next.history.length - 1];
    setShowing(trick);
    if (trick.tie) fx.tick();
    else fx.good();
    timer.current = setTimeout(() => setShowing(null), SHOW_MS);
  }

  if (!players || !game)
    return (
      <DuelSetup
        game="pli"
        onStart={begin}
        rules={
          <>
            <li>
              {C.duel.pli.hand} cartes du groupe chacun, toutes visibles. {C.duel.pli.hand} manches.
            </li>
            <li>À chaque manche, une stat tombe : PV, ATQ, DEF ou VIT. Celui qui a la main pose une carte, l'autre répond.</li>
            <li>La plus forte valeur prend le pli et ouvre la manche suivante. Égalité : le pli reste à celui qui a ouvert.</li>
            <li>Tu ne connais pas la stat des manches suivantes : garder ta meilleure carte ou la jouer tout de suite, c'est tout le jeu.</li>
          </>
        }
      />
    );

  if (game.done && !showing) return <DuelEnd game="pli" players={players} score={game.score} onRematch={() => begin(players)} />;

  const total = game.stats.length;
  const trickNo = Math.min(total, showing ? game.history.length : game.trick + 1);
  const stat = showing ? showing.stat : game.stats[Math.min(game.trick, total - 1)];
  const table: [string | null, string | null] = showing ? showing.cards : game.table;

  const status = (p: 0 | 1): string => {
    const other = players[1 - p].name;
    if (showing) {
      const mine = showing.values[p];
      const theirs = showing.values[1 - p];
      if (showing.tie) return fill(DUEL.pli.tie, { name: players[showing.leader].name });
      return showing.winner === p ? `Tu prends le pli : ${mine} contre ${theirs}` : `Pli perdu : ${mine} contre ${theirs}`;
    }
    if (game.turn === p) return game.leader === p ? "À toi d'ouvrir" : "À toi de répondre";
    return game.leader === p ? fill(DUEL.pli.follow, { name: other }) : fill(DUEL.pli.lead, { name: other });
  };

  const zone = (p: 0 | 1) => {
    const active = !showing && game.turn === p;
    return (
      <section className={g.pliZone} data-flip={p === 1 ? "" : undefined} data-active={active ? "" : undefined} data-won={showing && !showing.tie && showing.winner === p ? "" : undefined} aria-label={players[p].name}>
        <header>
          <span>
            <small>{players[p].name}</small>
            <b>{status(p)}</b>
          </span>
          <span className={g.pliScore}>
            <b>{game.score[p]}</b>
            <small>{game.score[p] > 1 ? "plis" : "pli"}</small>
          </span>
        </header>
        <div className={g.pliHand} data-n={Math.max(game.hands[p].length, 1)}>
          {game.hands[p].map((id) => {
            const card = room.byId.get(id);
            if (!card) return null;
            return (
              <button key={id} type="button" disabled={!active} onClick={() => play(p, id)} aria-label={`${card.nickname}, ${STAT_LABEL[stat]} ${statValue(card, stat)}`}>
                <MiniCard card={card} stat={stat} />
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const slot = (p: 0 | 1) => {
    const id = table[p];
    const card = id ? room.byId.get(id) : null;
    return (
      <div className={g.pliSlot} data-flip={p === 1 ? "" : undefined} data-won={showing && showing.winner === p ? "" : undefined} data-lost={showing && showing.winner !== p ? "" : undefined}>
        {card ? (
          <>
            <MiniCard card={card} stat={stat} big />
            <strong>{statValue(card, stat)}</strong>
          </>
        ) : (
          <span className={g.pliWait} data-next={!showing && game.turn === p ? "" : undefined} />
        )}
      </div>
    );
  };

  const label = `Manche ${trickNo} sur ${total}`;
  return (
    <div className={g.board}>
      {zone(1)}
      <div className={g.pliTable}>
        <p className={g.pliStat} data-flip="">
          <b>{STAT_LABEL[stat]}</b> {label}
        </p>
        <div className={g.pliSlots}>
          {slot(1)}
          {slot(0)}
        </div>
        <p className={g.pliStat}>
          <b>{STAT_LABEL[stat]}</b> {label}
        </p>
        <button type="button" className={g.boardQuit} onClick={() => room.go("/")} aria-label="Quitter le duel">
          Quitter
        </button>
      </div>
      {zone(0)}
    </div>
  );
}
