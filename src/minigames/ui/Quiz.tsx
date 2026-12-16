"use client";
/** Quiz des potes (choix multiples, points à la vitesse) et Portrait-robot (un suspect, indice par indice). */
import { useEffect, useRef, useState } from "react";
import { MINIGAMES as C } from "../config";
import { APERO, GAMES, QUIZ, fill, plural } from "../copy";
import { potesPoints, robotPoints } from "../engine/quiz";
import type { QuizMode, QuizView } from "../types";
import { call, serverNow } from "./api";
import { fx } from "./fx";
import { Btn, Notice, OutcomePanel, PoolCard, Portrait, Screen, Tag, TimerBar, Voice, useNow, useRoom } from "./room";
import g from "./games.module.css";

type Phase = "intro" | "play" | "reveal" | "end";

const KIND: Record<string, string> = {
  roast: "Roast",
  titre: "Titre",
  top: "Stats",
  proprio: "Collection",
  photographe: "Photographe",
  type: "Type",
  rarete: "Rareté",
  duel: "Pronostic",
  robot: "Enquête",
};

/** Points en jeu à cet instant pour une question du Quiz des potes. */
function Worth({ deadline, frozen }: { deadline: number; frozen: boolean }) {
  const now = useNow(200);
  const at = useRef(now);
  if (!frozen) at.current = now;
  const elapsed = Math.max(0, at.current - (deadline - C.quiz.potes.questionMs));
  return <Tag tone="flash">{potesPoints(elapsed)} pts</Tag>;
}

export default function Quiz({ mode }: { mode: QuizMode }) {
  const room = useRoom();
  const { state } = room;
  const cfg = C.quiz[mode];
  const [view, setView] = useState<QuizView | null>(null);
  const [phase, setPhase] = useState<Phase>("intro");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [shown, setShown] = useState<QuizView["reveal"]>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await call<QuizView>(room.gid, "quiz/start", { mode });
      setView(next);
      setShown(null);
      setPicked(null);
      setPhase("play");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function answer(choice: string | null) {
    if (!view?.question || busy || phase !== "play") return;
    setBusy(true);
    setPicked(choice);
    try {
      const next = await call<QuizView>(room.gid, "quiz/answer", { runId: view.runId, choice });
      setShown(next.reveal);
      setPhase("reveal");
      if (next.reveal?.correct) fx.good();
      else fx.bad();
      timer.current = setTimeout(
        () => {
          setView(next);
          setPicked(null);
          setShown(null);
          setBusy(false);
          if (next.status === "playing") setPhase("play");
          else {
            setPhase("end");
            if (next.correct === next.total) fx.win();
            else fx.coin();
            void room.refresh();
          }
        },
        mode === "robot" ? 2600 : 1500,
      );
    } catch (e) {
      setError((e as Error).message);
      setPicked(null);
      setBusy(false);
    }
  }

  async function clue() {
    if (!view?.question || busy || phase !== "play") return;
    setBusy(true);
    try {
      setView(await call<QuizView>(room.gid, "quiz/clue", { runId: view.runId }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Chrono écoulé : la question est rendue sans réponse.
  const answerRef = useRef(answer);
  answerRef.current = answer;
  const deadline = view?.question?.deadline;
  useEffect(() => {
    if (phase !== "play" || !deadline) return;
    const id = setTimeout(() => void answerRef.current(null), Math.max(0, deadline - serverNow() + 150));
    return () => clearTimeout(id);
  }, [phase, deadline]);

  const game = GAMES[mode];
  const record = mode === "potes" ? state.records.potes : state.records.robot;

  if (phase === "intro" || !view) {
    return (
      <Screen title={game.name} kicker="Jeu solo">
        <section className={g.intro}>
          <Voice big>{game.pitch}</Voice>
          {mode === "potes" ? (
            <ol className={g.rules}>
              <li>À qui est ce roast, qui porte ce titre, laquelle tape le plus fort : tout sort des cartes du groupe.</li>
              <li>
                {C.quiz.potes.questions} questions, {C.quiz.potes.questionMs / 1000} secondes chacune.
              </li>
              <li>
                {C.quiz.potes.maxPoints} points si tu réponds dans les deux secondes, {C.quiz.potes.minPoints} au bout du chrono.
              </li>
            </ol>
          ) : (
            <ol className={g.rules}>
              <li>Un suspect à identifier parmi les cartes du groupe, {C.quiz.robot.targets} dossiers par partie.</li>
              <li>Les indices tombent un par un : signalement, pièces à conviction, nom de code, déposition, photo floue.</li>
              <li>{C.quiz.robot.points.join(", ")} points selon le nombre d'indices demandés.</li>
            </ol>
          )}
          <p className={g.small}>{record ? `Record du groupe : ${record.username}, ${record.score} points.` : "Aucun record dans ce groupe pour l'instant."}</p>
          {error && <Notice tone="erreur">{error}</Notice>}
          <Btn block disabled={busy} onClick={() => void start()}>
            C'est parti
          </Btn>
        </section>
      </Screen>
    );
  }

  if (phase === "end") {
    const wrong = view.total - view.correct;
    return (
      <Screen title={game.name} kicker="Résultat">
        {view.outcome && (
          <OutcomePanel
            outcome={view.outcome}
            title={`${view.score} points`}
            lines={[["Bonnes réponses", `${view.correct} sur ${view.total}`]]}
            apero={wrong > 0 ? fill(APERO.quiz, { n: plural(wrong, "erreur") }) : null}
          >
            <Btn disabled={busy} onClick={() => void start()}>
              Rejouer
            </Btn>
            <Btn kind="ghost" onClick={() => room.go("/")}>
              Retour à la salle
            </Btn>
          </OutcomePanel>
        )}
      </Screen>
    );
  }

  const q = view.question!;
  const revealing = phase === "reveal" && shown;
  // Deux indices « photo » se suivent (très floue, puis moins) : on ne montre que la plus nette.
  const clues = (q.clues ?? []).filter((c, i, all) => c.kind !== "photo" || !all.slice(i + 1).some((x) => x.kind === "photo"));
  const cluesShown = q.clues?.length ?? 0;
  const optionState = (id: string) => {
    if (!revealing) return picked === id ? "picked" : undefined;
    if (id === shown.answer) return "right";
    return id === shown.choice ? "wrong" : "out";
  };

  return (
    <Screen title={game.name} kicker={`${mode === "robot" ? "Dossier" : "Question"} ${view.index + 1} sur ${view.total}`} right={<span className={g.points}>{view.score} pts</span>}>
      <TimerBar deadline={q.deadline} total={cfg.questionMs} paused={phase !== "play"} />
      <div className={g.quizHead}>
        <Tag>{KIND[q.kind] ?? "Question"}</Tag>
        {mode === "potes" ? <Worth deadline={q.deadline} frozen={phase !== "play"} /> : <Tag tone="flash">{q.worth} pts</Tag>}
      </div>
      <h2 className={g.prompt}>{q.prompt}</h2>

      {mode === "potes" && q.quote && <blockquote className={g.quote}>{q.quote}</blockquote>}
      {mode === "potes" && !!q.cardIds?.length && (
        <div className={g.quizCards} data-n={q.cardIds.length}>
          {q.cardIds.map((id) => (
            <Portrait key={id} id={id} />
          ))}
        </div>
      )}

      {mode === "robot" &&
        (revealing && shown.cardId ? (
          <div className={g.suspect}>
            <PoolCard id={shown.cardId} />
          </div>
        ) : (
          <>
            <ol className={g.clues}>
              {clues.map((c, i) => (
                <li key={`${view.index}-${i}`} data-kind={c.kind}>
                  <small>{QUIZ.clueLabels[c.kind]}</small>
                  {c.kind === "photo" && c.photo ? (
                    <div className={g.cluePhoto}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={c.photo} alt="" draggable={false} style={{ filter: `blur(${c.blur ?? 12}px)` }} />
                    </div>
                  ) : (
                    <p>{c.text}</p>
                  )}
                </li>
              ))}
            </ol>
            {cluesShown < (q.cluesTotal ?? 0) && (
              <Btn kind="ghost" block small disabled={busy || phase !== "play"} onClick={() => void clue()}>
                Indice suivant : {robotPoints(cluesShown + 1)} pts au lieu de {q.worth}
              </Btn>
            )}
          </>
        ))}

      <div className={g.options} data-n={q.options.length}>
        {q.options.map((o, i) => (
          <button key={o.id} type="button" className={g.option} data-state={optionState(o.id)} disabled={phase !== "play" || busy} onClick={() => void answer(o.id)}>
            <i>{"ABCD"[i]}</i>
            <span>{o.label}</span>
          </button>
        ))}
      </div>

      {revealing && (
        <p className={g.verdict} data-ok={shown.correct ? "" : undefined} role="status">
          {shown.correct ? `${QUIZ.right[view.index % QUIZ.right.length]} +${shown.points}` : shown.choice === null ? QUIZ.timeout : QUIZ.wrong[view.index % QUIZ.wrong.length]}
        </p>
      )}
      {error && <Notice tone="erreur">{error}</Notice>}
    </Screen>
  );
}
