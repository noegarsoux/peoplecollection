"use client";
/** Ce que les deux duels sur un seul téléphone partagent : choisir son adversaire, puis le bilan. */
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { MINIGAMES as C } from "../config";
import { APERO, DUEL, GAMES, fill } from "../copy";
import type { DuelGame } from "../types";
import { call } from "./api";
import { fx } from "./fx";
import { Btn, Heading, Notice, Screen, Tag, Voice, useRoom } from "./room";
import g from "./games.module.css";

export type DuelPlayer = { uid: string | null; name: string };
export type DuelPlayers = [DuelPlayer, DuelPlayer];

type Record2 = { a: string; b: string; aWins: number; bWins: number; draws: number };
type Result = { coins: Record<string, number>; record: Record2 | null };

/** Avant la partie : le joueur du téléphone choisit qui s'assoit en face. */
export function DuelSetup({ game, rules, onStart }: { game: DuelGame; rules: ReactNode; onStart: (players: DuelPlayers) => void }) {
  const room = useRoom();
  const { state } = room;
  const others = state.members.filter((m) => m.id !== state.me.id);
  const [rival, setRival] = useState<string>(others[0]?.id ?? "invite");
  const [guest, setGuest] = useState("");
  const left = Math.max(0, state.day.duelsRewardable - state.day.duelsRewarded);

  function start() {
    const member = others.find((m) => m.id === rival);
    const second: DuelPlayer = member ? { uid: member.id, name: member.username } : { uid: null, name: guest.trim().slice(0, 20) || DUEL.guest };
    fx.bell();
    onStart([{ uid: state.me.id, name: state.me.username }, second]);
  }

  return (
    <Screen title={GAMES[game].name} kicker="Deux joueurs, un téléphone">
      <section className={g.intro}>
        <Voice big>{GAMES[game].pitch}</Voice>
        <ol className={g.rules}>{rules}</ol>
      </section>

      <Heading>En face de toi</Heading>
      <div className={g.chips} role="group" aria-label="Adversaire">
        {others.map((m) => (
          <button key={m.id} type="button" aria-pressed={rival === m.id} onClick={() => setRival(m.id)}>
            {m.username}
          </button>
        ))}
        <button type="button" aria-pressed={rival === "invite"} onClick={() => setRival("invite")}>
          {DUEL.guest}
        </button>
      </div>
      {rival === "invite" && (
        <label className={g.field}>
          <span>Son prénom</span>
          <input value={guest} maxLength={20} placeholder={DUEL.guest} onChange={(e) => setGuest(e.target.value)} enterKeyHint="done" />
        </label>
      )}

      <p className={g.small}>
        Pose le téléphone à plat entre vous deux : {state.me.username} en bas de l'écran, l'adversaire en haut. Prime de participation : {C.duel.coins} jetons pour chaque joueur du groupe,{" "}
        {left > 0 ? `encore ${left} aujourd'hui pour toi` : "déjà toutes prises aujourd'hui pour toi"}.
      </p>
      <div className={g.sticky}>
        <Btn block onClick={start}>
          Commencer le duel
        </Btn>
      </div>
    </Screen>
  );
}

/** Fin du duel : le score est enregistré une seule fois, puis on affiche la prime et le face-à-face. */
export function DuelEnd({ game, players, score, onRematch }: { game: DuelGame; players: DuelPlayers; score: [number, number]; onRematch: () => void }) {
  const room = useRoom();
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    if (score[0] !== score[1]) fx.win();
    call<Result>(room.gid, "duel/finish", { game, players: players.map((p) => (p.uid ? { uid: p.uid } : { name: p.name })), score })
      .then((res) => {
        setResult(res);
        void room.refresh();
      })
      .catch((e) => setError((e as Error).message));
    // Une seule fois, à l'arrivée sur le bilan.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = score[0] === score[1];
  const w = score[0] > score[1] ? 0 : 1;
  const lines = DUEL[game].win;
  const line = draw ? "Personne ne lâche. Il va falloir une belle." : fill(lines[(score[0] + score[1]) % lines.length], { name: players[w].name, a: score[w], b: score[1 - w] });
  const record = result?.record;
  const nameOf = (uid: string) => players.find((p) => p.uid === uid)?.name ?? "?";

  return (
    <Screen title={GAMES[game].name} kicker="Résultat">
      <section className={g.duelEnd}>
        <Tag tone="flash">{draw ? "Égalité" : "Victoire"}</Tag>
        <h2>{draw ? "Match nul" : players[w].name}</h2>
        <div className={g.duelScore}>
          <span data-won={!draw && w === 0 ? "" : undefined}>
            <small>{players[0].name}</small>
            <b>{score[0]}</b>
          </span>
          <i>à</i>
          <span data-won={!draw && w === 1 ? "" : undefined}>
            <small>{players[1].name}</small>
            <b>{score[1]}</b>
          </span>
        </div>
        <Voice>{line}</Voice>
        {room.apero && <p className={g.aperoNote}>{draw ? APERO.duelDraw : fill(APERO.duel, { loser: players[1 - w].name })}</p>}

        {error && <Notice tone="erreur">{error}</Notice>}
        {result && (
          <ul className={g.duelFacts}>
            {players
              .filter((p) => p.uid)
              .map((p) => (
                <li key={p.uid}>
                  <span>{p.name}</span>
                  <b>{result.coins[p.uid!] > 0 ? `+${result.coins[p.uid!]} jetons` : "prime du jour déjà prise"}</b>
                </li>
              ))}
            {record && (
              <li>
                <span>Face-à-face</span>
                <b>
                  {nameOf(record.a)} {record.aWins} · {record.bWins} {nameOf(record.b)}
                  {record.draws ? ` · ${record.draws} nul${record.draws > 1 ? "s" : ""}` : ""}
                </b>
              </li>
            )}
          </ul>
        )}
        <div className={g.row}>
          <Btn onClick={onRematch}>Revanche</Btn>
          <Btn kind="ghost" onClick={() => room.go("/")}>
            Retour à la salle
          </Btn>
        </div>
      </section>
    </Screen>
  );
}
