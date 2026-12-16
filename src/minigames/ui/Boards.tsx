"use client";
/** Classements et records de la salle. */
import { useEffect, useState } from "react";
import { GAMES } from "../copy";
import type { BoardEntry, Boards as BoardsData } from "../types";
import { call } from "./api";
import { Heading, Loader, Notice, RankList, Screen, Voice, useRoom } from "./room";
import g from "./games.module.css";

const EMPTY = "Personne n'a encore joué. La place est à prendre.";

export default function Boards() {
  const room = useRoom();
  const [boards, setBoards] = useState<BoardsData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    call<BoardsData>(room.gid, "boards")
      .then((b) => alive && setBoards(b))
      .catch((e) => alive && setError((e as Error).message));
    return () => {
      alive = false;
    };
  }, [room.gid]);

  const block = (title: string, entries: BoardEntry[], unit: string, note?: string) => (
    <section className={g.boardBlock}>
      <Heading>{title}</Heading>
      {note && <p className={g.small}>{note}</p>}
      <RankList entries={entries} unit={unit} empty={EMPTY} />
    </section>
  );

  return (
    <Screen title="Classements" kicker="Qui tient la salle">
      <section className={g.intro}>
        <Voice big>Les records restent. Les excuses aussi.</Voice>
      </section>
      {error && <Notice tone="erreur">{error}</Notice>}
      {!boards && !error && <Loader label="On sort les registres…" />}
      {boards && (
        <>
          {block(GAMES.hl.name, boards.hl, "de série", "Meilleure série de chaque joueur.")}
          {block(GAMES.potes.name, boards.potes, "pts")}
          {block(GAMES.robot.name, boards.robot, "pts")}
          {block(GAMES.arena.name, boards.arena, "victoires", "Victoires cumulées.")}
          {block(GAMES.tournoi.name, boards.tournois, "titres")}
          {block("Paris de la semaine", boards.paris, "jetons", "Gains moins mises depuis lundi 6 h. Un chiffre négatif, c'est un mécène.")}
          <section className={g.boardBlock}>
            <Heading>Face-à-face</Heading>
            {boards.duels.length === 0 ? (
              <p className={g.small}>Aucun duel entre deux joueurs du groupe pour l'instant.</p>
            ) : (
              <ul className={g.duelFacts}>
                {boards.duels.map((d) => (
                  <li key={`${d.a}|${d.b}`}>
                    <span>
                      {d.aName} contre {d.bName}
                    </span>
                    <b>
                      {d.aWins} à {d.bWins}
                      {d.draws ? ` · ${d.draws} nul${d.draws > 1 ? "s" : ""}` : ""}
                    </b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </Screen>
  );
}
