"use client";
/**
 * Une affiche du Ring : les deux coins, les cotes, le guichet, puis le résultat et sa rediffusion.
 * Sert aussi aux matchs d'un tournoi (le tournoi pilote alors lui-même les rediffusions).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { MINIGAMES as C } from "../config";
import { APERO, RING, fill } from "../copy";
import { payoutOf } from "../engine/bets";
import type { FightView } from "../types";
import { hash32 } from "../util";
import { call } from "./api";
import { fx } from "./fx";
import Replay from "./Replay";
import { Btn, Notice, SideBlock, Tag, Voice, duration, useNow, useRoom } from "./room";
import g from "./games.module.css";

const STAKES = [5, 10, 20, 50, 100];
const SEEN_KEY = "mg_vus";
/** Un résultat tout frais reste caché tant qu'on n'a pas regardé le combat, même sans ticket. */
const FRESH_MS = 3 * 60_000;

function readSeen(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(raw) ? raw.map(String) : [];
  } catch {
    return [];
  }
}

/** Les combats dont ce téléphone a déjà vu le résultat (les soixante derniers). */
export function useSeen(): [ReadonlySet<string>, (id: string) => void] {
  const [seen, setSeen] = useState<Set<string>>(() => new Set(typeof window === "undefined" ? [] : readSeen()));
  const mark = useCallback((id: string) => {
    setSeen((cur) => {
      if (cur.has(id)) return cur;
      const next = [...cur, id].slice(-60);
      try {
        localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      } catch {
        /* navigation privée : le résultat sera simplement remontré */
      }
      return new Set(next);
    });
  }, []);
  return [seen, mark];
}

/** Une seule rediffusion s'ouvre toute seule à la fois. */
let autoReplay = false;

export const kindLabel = (f: FightView) => (f.kind === "express" ? RING.express : f.kind === "creneau" ? RING.slot : f.hook);

export default function FightPoster({
  fight,
  seen,
  onSeen,
  onUpdate,
  focus,
  managed,
}: {
  fight: FightView;
  seen: boolean;
  onSeen: (id: string) => void;
  onUpdate: (fight: FightView) => void;
  /** Affiche ouverte depuis un lien : elle se comporte comme si on avait un ticket dessus. */
  focus?: boolean;
  /** Match de tournoi : l'écran du tournoi suit l'horloge et lance les rediffusions lui-même. */
  managed?: boolean;
}) {
  const room = useRoom();
  const { state } = room;
  // Un match de tournoi quitte l'affiche dès qu'il est joué : ici, il reste « sur le ring ».
  const resolved = !managed && fight.status === "resolved" && fight.winner !== undefined && fight.seed !== undefined;
  const now = useNow(resolved ? 5000 : 500);
  const [side, setSide] = useState<0 | 1 | null>(null);
  const [stake, setStake] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [watching, setWatching] = useState(false);

  const open = fight.status === "open" && now < fight.closesAt && now >= fight.opensAt;
  const bet = fight.myBet;
  const hidden = resolved && !seen && (!!bet || !!focus || now - fight.revealAt < FRESH_MS);

  // L'heure du combat est passée : on demande le résultat au serveur (c'est cette visite qui le fait jouer).
  const asked = useRef(0);
  useEffect(() => {
    if (managed || resolved || now < fight.revealAt + 400 || now - asked.current < 2500) return;
    asked.current = now;
    call<FightView>(room.gid, `fights/${fight.id}`)
      .then(onUpdate)
      .catch(() => {});
  }, [managed, resolved, now, fight.revealAt, fight.id, room.gid, onUpdate]);

  // On attendait ce combat devant l'affiche : la rediffusion démarre toute seule.
  const waited = useRef(!resolved);
  useEffect(() => {
    if (!resolved) {
      waited.current = true;
      return;
    }
    if (!waited.current || managed) return;
    waited.current = false;
    if (!seen && (bet || focus) && !autoReplay && document.visibilityState === "visible") {
      autoReplay = true;
      setWatching(true);
    }
  }, [resolved, managed, seen, bet, focus]);
  useEffect(
    () => () => {
      if (watching) autoReplay = false;
    },
    [watching],
  );

  function reveal() {
    setWatching(false);
    autoReplay = false;
    if (seen) return;
    onSeen(fight.id);
    if (bet) {
      if (bet.side === fight.winner) fx.win();
      else fx.bad();
      // Le solde n'est mis à jour qu'ici : avant, il aurait vendu la mèche.
      void room.refresh();
    }
  }

  const cap = Math.min(C.bets.maxStake, state.me.coins, state.day.stakeCap - state.day.stakes);
  const playable = STAKES.filter((n) => n <= cap);
  const amount = playable.includes(stake) ? stake : (playable[playable.length - 1] ?? 0);

  async function place() {
    if (side === null || !amount || busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await call<FightView>(room.gid, "fights/bet", { fightId: fight.id, side, stake: amount });
      fx.coin();
      room.patch((cur) => ({ ...cur, me: { ...cur.me, coins: cur.me.coins - amount }, day: { ...cur.day, stakes: cur.day.stakes + amount } }));
      onUpdate(next);
      setSide(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const shown = resolved && !hidden;
  const result = (i: 0 | 1) => (shown ? (fight.winner === i ? "won" : "lost") : null);
  const won = shown && bet ? bet.side === fight.winner : false;
  const pickOf = (list: readonly string[]) => list[hash32(fight.id) % list.length];
  const corner = (i: 0 | 1) => (
    <SideBlock
      side={fight.sides[i]}
      odds={fight.odds[i]}
      corner={i}
      result={result(i)}
      pressed={side === i}
      onClick={
        open && !bet
          ? () => {
              fx.tap();
              setSide(side === i ? null : i);
            }
          : undefined
      }
    >
      {fight.pool[i] > 0 && <span className={g.posterPool}>{fight.pool[i]} misés</span>}
      {bet?.side === i && <span className={g.posterMine}>Ton coin</span>}
    </SideBlock>
  );

  return (
    <article className={g.poster} data-kind={fight.kind} data-live={!resolved ? "" : undefined} id={`combat-${fight.id}`}>
      <header className={g.posterHead}>
        <Tag tone={fight.kind === "express" && !resolved ? "red" : undefined}>{kindLabel(fight)}</Tag>
        {resolved ? (
          <Tag tone="dim">Terminé</Tag>
        ) : open ? (
          <Tag tone="flash">Guichet ouvert · {duration(fight.closesAt - now)}</Tag>
        ) : now < fight.opensAt ? (
          <Tag tone="dim">Ouverture dans {duration(fight.opensAt - now)}</Tag>
        ) : (
          <Tag tone="red">{now < fight.revealAt ? `Combat dans ${duration(fight.revealAt - now)}` : "Sur le ring"}</Tag>
        )}
      </header>
      <h3 className={g.posterTitle}>{fight.title}</h3>
      {fight.kind !== "tournoi" && <Voice>{fight.hook}</Voice>}

      <div className={g.posterSides}>
        {corner(0)}
        <span className={g.posterVs} aria-hidden="true">
          VS
        </span>
        {corner(1)}
      </div>

      {open && !bet && (
        <div className={g.wicket}>
          {cap < C.bets.minStake ? (
            <p className={g.small}>{state.day.stakeCap - state.day.stakes < C.bets.minStake ? `Plafond de mises atteint pour aujourd'hui (${state.day.stakeCap} jetons). Le guichet rouvre à 6 h.` : "Plus assez de jetons pour miser. Va en gagner ailleurs, on garde ta place."}</p>
          ) : side === null ? (
            <p className={g.small}>Touche un coin pour parier dessus.</p>
          ) : (
            <>
              <div className={g.stakes} role="group" aria-label="Mise">
                {STAKES.map((n) => (
                  <button key={n} type="button" aria-pressed={amount === n} disabled={n > cap} onClick={() => setStake(n)}>
                    {n}
                  </button>
                ))}
              </div>
              <p className={g.slip}>{fill(RING.slip, { stake: amount, odds: fight.odds[side].toFixed(2), gain: payoutOf(amount, fight.odds[side]) })}</p>
              <Btn block disabled={busy} onClick={() => void place()}>
                Miser {amount} sur {fight.sides[side].label}
              </Btn>
            </>
          )}
        </div>
      )}
      {error && <Notice tone="erreur">{error}</Notice>}

      {!open && !bet && !resolved && <p className={g.small}>{pickOf(RING.closed)}</p>}

      {bet && (
        <div className={g.ticket} data-state={shown ? (won ? "won" : "lost") : undefined}>
          <span>Ticket</span>
          <b>
            {bet.stake} sur {fight.sides[bet.side].label}
          </b>
          <span>
            ×{bet.odds.toFixed(2)} · {shown ? (won ? `encaissé ${bet.paid ?? bet.gain}` : "perdu") : `${bet.gain} si ça passe`}
          </span>
          {shown && <i>{won ? "Gagnant" : "Perdant"}</i>}
        </div>
      )}

      {hidden && (
        <div className={g.posterEnd}>
          <p className={g.small}>Le combat est terminé. Le résultat reste sous enveloppe tant que tu ne l'as pas regardé.</p>
          <div className={g.row}>
            <Btn onClick={() => setWatching(true)}>Regarder le combat</Btn>
            <Btn kind="ghost" onClick={reveal}>
              Résultat direct
            </Btn>
          </div>
        </div>
      )}

      {shown && (
        <div className={g.posterEnd}>
          <Voice>{bet ? pickOf(won ? RING.won : RING.lost) : fill(pickOf(RING.speakerWin), { winner: fight.sides[fight.winner!].label })}</Voice>
          {room.apero && bet && !won && <p className={g.aperoNote}>{APERO.betLost}</p>}
          {room.apero && bet && won && bet.odds >= 3 && <p className={g.aperoNote}>{APERO.betWon}</p>}
          <Btn kind="ghost" small onClick={() => setWatching(true)}>
            Revoir le combat
          </Btn>
        </div>
      )}

      {fight.bettors.length > 0 && (
        <ul className={g.bettors} aria-label="Tickets du groupe">
          {fight.bettors.map((b) => (
            <li key={b.uid} data-corner={b.side} data-me={b.uid === state.me.id ? "" : undefined}>
              {b.username} <b>{b.stake}</b>
            </li>
          ))}
        </ul>
      )}

      {watching && resolved && <Replay sides={fight.sides} seed={fight.seed!} winner={fight.winner} title={fight.title} closeLabel={seen ? "Fermer" : bet ? "Voir mon ticket" : "Continuer"} onClose={reveal} />}
    </article>
  );
}
