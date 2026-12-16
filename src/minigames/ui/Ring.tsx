"use client";
/** Le Ring : le combat du moment, les combats express lancés en soirée, les tickets et les résultats. */
import { useCallback, useEffect, useRef, useState } from "react";
import { MINIGAMES as C } from "../config";
import { GAMES } from "../copy";
import type { FightView, TournamentView } from "../types";
import { call, serverNow } from "./api";
import FightPoster, { useSeen } from "./FightPoster";
import { Btn, Heading, Notice, Screen, Voice, useRoom } from "./room";
import g from "./games.module.css";

type Live = { coins: number; fights: FightView[]; tournaments: TournamentView[] };

export default function Ring({ focus }: { focus?: string }) {
  const room = useRoom();
  const { state } = room;
  const [fights, setFights] = useState<FightView[]>(state.fights);
  const [seen, markSeen] = useSeen();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const update = useCallback((f: FightView) => setFights((cur) => (cur.some((x) => x.id === f.id) ? cur.map((x) => (x.id === f.id ? f : x)) : [f, ...cur])), []);

  // Un combat proche de son dénouement : on regarde le ring de près. Sinon, un coup d'œil de temps en temps.
  const soon = useRef(false);
  soon.current = fights.some((f) => f.status !== "resolved" && (f.kind === "express" || f.revealAt - serverNow() < 2 * 60_000));

  const focusRef = useRef(focus);
  focusRef.current = focus;
  useEffect(() => {
    let stop = false;
    let id: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      if (document.visibilityState === "visible") {
        try {
          const live = await call<Live>(room.gid, "live");
          // L'affiche ouverte depuis un lien reste à l'écran même si elle a quitté la liste du serveur.
          if (!stop) setFights((cur) => [...live.fights, ...cur.filter((f) => f.id === focusRef.current && !live.fights.some((x) => x.id === f.id))]);
        } catch {
          /* le prochain passage réessaiera */
        }
      }
      if (!stop) id = setTimeout(tick, soon.current ? 4000 : 30_000);
    };
    id = setTimeout(tick, 0);
    return () => {
      stop = true;
      clearTimeout(id);
    };
  }, [room.gid]);

  // Affiche demandée par un lien mais absente de la liste : on va la chercher.
  const fetched = useRef("");
  useEffect(() => {
    if (!focus || fetched.current === focus || fights.some((f) => f.id === focus)) return;
    fetched.current = focus;
    call<FightView>(room.gid, `fights/${focus}`)
      .then(update)
      .catch((e) => setError((e as Error).message));
  }, [focus, fights, room.gid, update]);

  async function express() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const made = await call<FightView>(room.gid, "fights/express", {});
      update(made);
      room.go(`/ring/${made.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ordered = focus ? [...fights].sort((a, b) => Number(b.id === focus) - Number(a.id === focus)) : fights;
  const upcoming = ordered.filter((f) => f.status !== "resolved" || f.id === focus || (!seen.has(f.id) && !!f.myBet));
  const past = ordered.filter((f) => !upcoming.includes(f));
  const expressRunning = fights.some((f) => f.kind === "express" && f.status !== "resolved");
  const poster = (f: FightView) => <FightPoster key={f.id} fight={f} seen={seen.has(f.id)} onSeen={markSeen} onUpdate={update} focus={f.id === focus} />;

  return (
    <Screen title={GAMES.ring.name} kicker="Paris du groupe" back="/">
      <section className={g.intro}>
        <Voice big>{GAMES.ring.pitch}</Voice>
        <p className={g.small}>
          Un combat toutes les deux heures, guichet ouvert jusqu'au dernier moment. Mises de {C.bets.minStake} à {C.bets.maxStake} jetons, un ticket par combat, {state.day.stakeCap} jetons par jour au plus ({state.day.stakes} misés aujourd'hui).
        </p>
        {!expressRunning && (
          <Btn kind="paper" block disabled={busy} onClick={() => void express()}>
            Lancer un combat express
          </Btn>
        )}
        <p className={g.small}>Combat express : tout le groupe est prévenu, {Math.round(C.bets.expressMs / 1000)} secondes pour parier, résultat dans la foulée.</p>
      </section>
      {error && <Notice tone="erreur">{error}</Notice>}

      {upcoming.length > 0 ? <div className={g.posters}>{upcoming.map(poster)}</div> : <Notice>Le ring est vide pour l'instant. Lance un combat express pour le remplir.</Notice>}

      {past.length > 0 && (
        <>
          <Heading>Derniers résultats</Heading>
          <div className={g.posters}>{past.map(poster)}</div>
        </>
      )}
    </Screen>
  );
}
