"use client";
/** Quitte ou double : plus ou moins sur les stats des cartes, avec une cagnotte à risquer. */
import { useEffect, useRef, useState } from "react";
import { MINIGAMES as C } from "../config";
import { APERO, GAMES, HL, fill } from "../copy";
import { STAT_LABEL, STAT_OF } from "../engine/pool";
import type { HlGuess, HlView } from "../types";
import { call, serverNow } from "./api";
import { fx } from "./fx";
import { Btn, Heading, Notice, OutcomePanel, Portrait, RankList, Screen, Tag, TimerBar, Voice, useRoom } from "./room";
import g from "./games.module.css";

type Phase = "intro" | "play" | "reveal" | "end";

const Arrow = ({ down }: { down?: boolean }) => (
  <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="square" aria-hidden="true" style={down ? { transform: "rotate(180deg)" } : undefined}>
    <path d="M5 15l7-8 7 8" />
  </svg>
);

export default function HigherLower({ daily }: { daily: boolean }) {
  const room = useRoom();
  const { state, byId } = room;
  const [view, setView] = useState<HlView | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shown, setShown] = useState<HlView["reveal"]>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await call<HlView>(room.gid, "hl/start", { daily });
      setView(next);
      setShown(null);
      setPhase("play");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function guess(choice: HlGuess | "temps") {
    if (!view || busy || phase !== "play") return;
    setBusy(true);
    try {
      const next = await call<HlView>(room.gid, "hl/guess", { runId: view.runId, guess: choice });
      const ok = !!next.reveal?.correct;
      setShown(next.reveal);
      setPhase("reveal");
      if (ok) fx.good();
      else fx.bad();
      timer.current = setTimeout(
        () => {
          setView(next);
          setBusy(false);
          if (next.status === "playing") {
            setPhase("play");
            if (next.reveal && next.reveal.leftValue === next.reveal.rightValue) room.say(HL.equal);
            else if (next.streak > 0 && next.streak % C.hl.safeEvery === 0) room.say(fill(HL.safe, { n: next.secured }));
          } else {
            setPhase("end");
            if (next.status === "cleared") fx.win();
            void room.refresh();
          }
        },
        ok ? 1150 : 1700,
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function cash() {
    if (!view || busy || phase !== "play" || view.streak < 1) return;
    setBusy(true);
    try {
      const next = await call<HlView>(room.gid, "hl/cash", { runId: view.runId });
      setView(next);
      setPhase("end");
      fx.coin();
      void room.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Le chrono est tenu par le serveur ; quand il est écoulé, le navigateur le lui signale.
  const guessRef = useRef(guess);
  guessRef.current = guess;
  const deadline = view?.step?.deadline;
  useEffect(() => {
    if (phase !== "play" || !deadline) return;
    const id = setTimeout(() => void guessRef.current("temps"), Math.max(0, deadline - serverNow() + 150));
    return () => clearTimeout(id);
  }, [phase, deadline]);

  const kicker = daily ? "Défi du jour" : "Jeu solo";

  if (phase === "intro" || !view) {
    const done = daily && state.daily.played;
    return (
      <Screen title={GAMES.hl.name} kicker={kicker}>
        <section className={g.intro}>
          <Voice big>{daily ? "La même série pour tout le groupe. Une seule tentative." : GAMES.hl.pitch}</Voice>
          <ol className={g.rules}>
            <li>Deux cartes du groupe, une stat. La seconde en a plus, ou moins ?</li>
            <li>Chaque bon choix gonfle la cagnotte : 1, 1, 2, 2, 3, 3 jetons…</li>
            <li>
              Tous les {C.hl.safeEvery} bons choix, la cagnotte est à l'abri. Une erreur et tu ne gardes que ça.
            </li>
            <li>{C.hl.stepMs / 1000} secondes par choix. Tu peux encaisser quand tu veux.</li>
          </ol>
          {daily && !done && (
            <p className={g.small}>
              {C.hl.dailyPlayBonus} jetons pour jouer, {C.hl.dailyWinnerBonus} de plus demain pour la meilleure série du groupe.
            </p>
          )}
          {!daily && (
            <p className={g.small}>
              {state.records.hl ? `Record du groupe : ${state.records.hl.username}, série de ${state.records.hl.score}.` : "Aucun record dans ce groupe. Le premier est toujours le plus facile."}
              {state.records.myHl > 0 ? ` Ton record : ${state.records.myHl}.` : ""}
            </p>
          )}
          {error && <Notice tone="erreur">{error}</Notice>}
          {done ? (
            <Notice>{state.daily.myScore === null ? "Tu as déjà une tentative en cours aujourd'hui." : `Ta série du jour : ${state.daily.myScore}. ${HL.dailyDone}`}</Notice>
          ) : (
            <Btn block disabled={busy} onClick={() => void start()}>
              {daily ? "Tenter ma chance" : "C'est parti"}
            </Btn>
          )}
        </section>
        {daily && state.daily.board.length > 0 && (
          <>
            <Heading>Classement du jour</Heading>
            <RankList entries={state.daily.board} />
          </>
        )}
      </Screen>
    );
  }

  if (phase === "end") {
    const r = view.reveal;
    const lost = view.status === "lost";
    const title = view.status === "cleared" ? "Série vidée" : view.status === "cashed" ? "Encaissé" : r?.guess === "temps" ? "Temps écoulé" : "Perdu";
    const apero = lost ? APERO.hlLost : view.streak >= 10 ? APERO.hlBig : null;
    return (
      <Screen title={GAMES.hl.name} kicker={kicker}>
        {lost && r && (
          <>
            <div className={g.hlDuel}>
              <Portrait id={r.left} label={STAT_LABEL[r.stat]} value={r.leftValue} />
              <span className={g.hlVs}>{r.rightValue > r.leftValue ? "<" : r.rightValue < r.leftValue ? ">" : "="}</span>
              <Portrait id={r.right} label={STAT_LABEL[r.stat]} value={r.rightValue} state="bad" />
            </div>
          </>
        )}
        {view.outcome && (
          <OutcomePanel
            outcome={view.outcome}
            title={title}
            apero={apero}
            lines={[
              ["Série", view.streak],
              ["Cagnotte", view.pot],
            ]}
          >
            {!daily && (
              <Btn disabled={busy} onClick={() => void start()}>
                Rejouer
              </Btn>
            )}
            <Btn kind="ghost" onClick={() => room.go("/")}>
              Retour à la salle
            </Btn>
          </OutcomePanel>
        )}
        {daily && state.daily.board.length > 0 && (
          <>
            <Heading>Classement du jour</Heading>
            <RankList entries={state.daily.board} />
          </>
        )}
      </Screen>
    );
  }

  const step = view.step!;
  const revealing = phase === "reveal" && shown;
  const left = byId.get(step.left);
  const right = byId.get(step.right);
  const inTier = view.streak % C.hl.safeEvery;
  return (
    <Screen title={GAMES.hl.name} kicker={kicker}>
      <TimerBar deadline={step.deadline} total={C.hl.stepMs} paused={phase !== "play"} />
      <div className={g.hlScore}>
        <div>
          <small>Série</small>
          <b>{view.streak}</b>
        </div>
        <div data-main="">
          <small>Cagnotte</small>
          <b>{view.pot}</b>
        </div>
        <div>
          <small>À l'abri</small>
          <b>{view.secured}</b>
        </div>
      </div>
      <div className={g.hlTier} aria-label={`Palier à ${view.nextSafeAt}`}>
        {Array.from({ length: C.hl.safeEvery }, (_, i) => (
          <i key={i} data-on={i < inTier ? "" : undefined} />
        ))}
        <span>Palier à {view.nextSafeAt}</span>
      </div>

      <div className={g.hlDuel} key={step.index}>
        <Portrait id={step.left} label={STAT_LABEL[step.stat]} value={step.leftValue} />
        <span className={g.hlVs}>{STAT_LABEL[step.stat]}</span>
        <Portrait
          id={step.right}
          label={STAT_LABEL[step.stat]}
          value={revealing ? shown.rightValue : "?"}
          state={revealing ? (shown.correct ? "good" : "bad") : undefined}
          stamp={revealing ? (shown.correct ? "Juste" : shown.guess === "temps" ? "Trop tard" : "Raté") : undefined}
        />
      </div>

      <p className={g.hlQuestion}>{fill(HL.question, { right: right?.nickname ?? "Cette carte", stat: STAT_OF[step.stat], left: left?.nickname ?? "l'autre" })}</p>

      <div className={g.hlChoices}>
        <button type="button" className={g.hlBtn} data-dir="plus" disabled={phase !== "play" || busy} onClick={() => void guess("plus")}>
          <Arrow />
          Plus
        </button>
        <button type="button" className={g.hlBtn} data-dir="moins" disabled={phase !== "play" || busy} onClick={() => void guess("moins")}>
          <Arrow down />
          Moins
        </button>
      </div>

      <div className={g.hlFoot}>
        <Btn kind="ghost" block disabled={view.streak < 1 || phase !== "play" || busy} onClick={() => void cash()}>
          {view.streak < 1 ? "Rien à encaisser pour l'instant" : `Encaisser ${view.pot} ${view.pot > 1 ? "jetons" : "jeton"}`}
        </Btn>
        <div className={g.hlHints}>
          <Tag tone="dim">Prochain bon choix : +{view.nextValue}</Tag>
          {view.target && <Tag tone="flash">{fill(HL.chase, { name: view.target.username, score: view.target.score })}</Tag>}
        </div>
      </div>
      {error && <Notice tone="erreur">{error}</Notice>}
    </Screen>
  );
}
