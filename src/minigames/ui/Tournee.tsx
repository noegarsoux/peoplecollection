"use client";
/**
 * La Tournée : jeu de table pour tout le groupe, sur un seul téléphone. On pioche une carte du groupe,
 * son type fait la loi. Rien n'est enregistré et rien ne rapporte de jetons : c'est un jeu d'ambiance.
 * Sans le mode apéro, les gorgées deviennent des points de gage.
 */
import { useRef, useState } from "react";
import { rarityOf } from "@/lib/game";
import { MINIGAMES as C } from "../config";
import { APERO, GAMES, TOURNEE, fill } from "../copy";
import { drawTournee, newMemory, tourneeDeck, unit } from "../engine/tournee";
import type { TourneeDraw, TourneeMemory, TourneePlayer } from "../engine/tournee";
import type { Card } from "../types";
import { randomOf } from "../util";
import { fx } from "./fx";
import { Btn, Heading, Notice, PoolCard, Screen, Tag, Voice, useRoom } from "./room";
import g from "./games.module.css";

type Table = { deck: string[]; rand: () => number; memory: TourneeMemory };

export default function Tournee() {
  const room = useRoom();
  const { state } = room;
  const soft = !room.apero;
  const [players, setPlayers] = useState<TourneePlayer[]>(() => [{ name: state.me.username, uid: state.me.id }]);
  const [guest, setGuest] = useState("");
  const [phase, setPhase] = useState<"table" | "jeu" | "addition">("table");
  const [turn, setTurn] = useState(0);
  const [dir, setDir] = useState(1);
  const [draw, setDraw] = useState<TourneeDraw | null>(null);
  const [drawn, setDrawn] = useState(0);
  const [tally, setTally] = useState<number[]>([]);
  const [water, setWater] = useState<number[]>([]);
  const table = useRef<Table | null>(null);

  const seated = (uid: string) => players.some((p) => p.uid === uid);
  const toggle = (m: { id: string; username: string }) => setPlayers((cur) => (cur.some((p) => p.uid === m.id) ? cur.filter((p) => p.uid !== m.id) : [...cur, { name: m.username, uid: m.id }]));

  function addGuest() {
    const name = guest.trim().replace(/\s+/g, " ").slice(0, 20);
    if (!name || players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return;
    setPlayers((cur) => [...cur, { name }]);
    setGuest("");
  }

  function start() {
    const rand = randomOf(Math.floor(Math.random() * 2 ** 31) || 1);
    table.current = { deck: [], rand, memory: newMemory() };
    setTally(players.map(() => 0));
    setWater(players.map(() => 0));
    setTurn(Math.floor(rand() * players.length));
    setDir(1);
    setDraw(null);
    setDrawn(0);
    setPhase("jeu");
    fx.bell();
  }

  function pick() {
    const t = table.current;
    if (!t || draw) return;
    let card: Card | undefined;
    // Une carte retirée du jeu entre-temps est simplement sautée.
    for (let i = 0; i < 80 && !card; i++) {
      if (!t.deck.length) t.deck = tourneeDeck(room.cards as unknown as Card[], t.rand);
      const id = t.deck.pop();
      if (!id) break;
      card = room.byId.get(id) as unknown as Card | undefined;
    }
    if (!card) return;
    const next = drawTournee(card, players, turn, t.rand, soft, t.memory);
    fx.coin();
    setDraw(next);
    setDrawn((n) => n + 1);
    setWater((cur) => cur.map((n) => Math.max(0, n - 1)));
    if (next.ruleId === "sens") setDir((d) => -d);
  }

  function add(i: number, n: number) {
    const before = tally[i] ?? 0;
    const after = Math.max(0, before + n);
    setTally((cur) => cur.map((x, j) => (j === i ? after : x)));
    // Passé un certain total, la maison envoie la personne à l'eau pour quelques tours.
    if (!soft && n > 0 && Math.floor(after / C.apero.waterAt) > Math.floor(before / C.apero.waterAt)) {
      setWater((cur) => cur.map((x, j) => (j === i ? C.apero.waterTurns : x)));
      room.say(fill(APERO.water, { name: players[i].name, n: C.apero.waterTurns }));
    }
  }

  function next() {
    setDraw(null);
    setTurn((cur) => (cur + dir + players.length) % players.length);
  }

  // --- Qui est à table ---------------------------------------------------------
  if (phase === "table")
    return (
      <Screen title={GAMES.tournee.name} kicker="Toute la table, un téléphone">
        <section className={g.intro}>
          <Voice big>{GAMES.tournee.pitch}</Voice>
          <ol className={g.rules}>
            <li>Chacun son tour pioche une carte du groupe. Son type choisit la règle, sa rareté le tarif.</li>
            <li>La personne sur la carte est à table ? Elle touche ses droits à l'image au lieu de trinquer.</li>
            <li>On peut toujours passer son tour. Personne n'est obligé de rien.</li>
          </ol>
          {soft ? (
            <Notice>
              <p>{TOURNEE.soft}</p>
              <div className={g.row}>
                <Btn kind="ghost" small onClick={() => room.setApero(true)}>
                  Passer en mode apéro
                </Btn>
              </div>
            </Notice>
          ) : (
            <Notice>
              <p>{APERO.notice}</p>
            </Notice>
          )}
        </section>

        <Heading right={<Tag tone={players.length >= 2 ? "flash" : "dim"}>{players.length} à table</Tag>}>{TOURNEE.setupTitle}</Heading>
        <p className={g.small}>{TOURNEE.setupHint}</p>
        <div className={g.chips} role="group" aria-label="Joueurs du groupe">
          {state.members.map((m) => (
            <button key={m.id} type="button" aria-pressed={seated(m.id)} onClick={() => toggle(m)}>
              {m.username}
            </button>
          ))}
          {players
            .filter((p) => !p.uid)
            .map((p) => (
              <button key={p.name} type="button" aria-pressed="true" onClick={() => setPlayers((cur) => cur.filter((x) => x !== p))} aria-label={`Retirer ${p.name}`}>
                {p.name} ×
              </button>
            ))}
        </div>
        <form
          className={g.addGuest}
          onSubmit={(e) => {
            e.preventDefault();
            addGuest();
          }}
        >
          <label className={g.field}>
            <span>Quelqu'un qui n'a pas le jeu</span>
            <input value={guest} maxLength={20} placeholder="Son prénom" onChange={(e) => setGuest(e.target.value)} enterKeyHint="done" />
          </label>
          <Btn kind="ghost" type="submit" disabled={!guest.trim()}>
            Ajouter
          </Btn>
        </form>
        <div className={g.sticky}>
          <Btn block disabled={players.length < 2} onClick={start}>
            {players.length < 2 ? "Il faut être deux au minimum" : "Servir la première carte"}
          </Btn>
        </div>
      </Screen>
    );

  // --- L'addition --------------------------------------------------------------
  if (phase === "addition") {
    const rows = players.map((p, i) => ({ name: p.name, n: tally[i] ?? 0 })).sort((a, b) => b.n - a.n);
    const none = rows.every((r) => r.n === 0);
    return (
      <Screen title={GAMES.tournee.name} kicker={TOURNEE.end}>
        <section className={g.duelEnd}>
          <Tag tone="flash">{drawn > 1 ? `${drawn} cartes servies` : `${drawn} carte servie`}</Tag>
          <h2>{TOURNEE.recap}</h2>
          {none ? (
            <Voice>{TOURNEE.recapNone}</Voice>
          ) : (
            <ul className={g.duelFacts}>
              {rows.map((r) => (
                <li key={r.name}>
                  <span>{r.name}</span>
                  <b>{unit(r.n, soft)}</b>
                </li>
              ))}
            </ul>
          )}
          {soft && !none && <p className={g.small}>Le plus gros total paie sa tournée de sodas.</p>}
          <div className={g.row}>
            <Btn onClick={() => setPhase("table")}>Nouvelle tournée</Btn>
            <Btn kind="ghost" onClick={() => room.go("/")}>
              Retour à la salle
            </Btn>
          </div>
        </section>
      </Screen>
    );
  }

  // --- La partie ---------------------------------------------------------------
  const current = players[turn];
  const card = draw ? room.byId.get(draw.cardId) : null;
  return (
    <Screen title={GAMES.tournee.name} kicker={soft ? "Version sans alcool" : "Mode apéro"} right={<Tag tone="dim">Carte {drawn + (draw ? 0 : 1)}</Tag>}>
      <div className={g.turn}>
        <small>{draw ? fill(TOURNEE.drawn, { joueur: current.name }) : "C'est au tour de"}</small>
        <b>{current.name}</b>
        {water[turn] > 0 && <Tag tone="flash">À l'eau, encore {water[turn]} tour{water[turn] > 1 ? "s" : ""}</Tag>}
      </div>

      {!draw ? (
        <button type="button" className={g.deck} onClick={pick}>
          <span>Piocher</span>
          <small>Touche le paquet</small>
        </button>
      ) : (
        <>
          <div className={g.drawn}>{card && <PoolCard id={card.id} />}</div>
          <article className={g.rule}>
            <header>
              <Tag tone="red">{card ? card.type : "Règle"}</Tag>
              <Tag tone="flash">
                {card ? `${rarityOf(card.rarity).label} · ` : ""}
                {unit(draw.sips, soft)}
              </Tag>
            </header>
            <h2>{draw.title}</h2>
            <p>{draw.text}</p>
            {draw.extras.length > 0 && (
              <ul>
                {draw.extras.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </article>

          <Heading>{soft ? "Qui a pris des points ?" : TOURNEE.tally}</Heading>
          <ul className={g.tally}>
            {players.map((p, i) => (
              <li key={`${p.name}-${i}`} data-water={water[i] > 0 ? "" : undefined}>
                <span>
                  {p.name}
                  {water[i] > 0 && <small> · à l'eau</small>}
                </span>
                <button type="button" onClick={() => add(i, -1)} disabled={!tally[i]} aria-label={`Retirer une ${soft ? "unité" : "gorgée"} à ${p.name}`}>
                  −
                </button>
                <b>{tally[i] ?? 0}</b>
                <button type="button" onClick={() => add(i, 1)} aria-label={`Ajouter une ${soft ? "unité" : "gorgée"} à ${p.name}`}>
                  +
                </button>
              </li>
            ))}
          </ul>
          <div className={g.sticky}>
            <Btn block onClick={next}>
              {TOURNEE.next}
            </Btn>
          </div>
        </>
      )}
      <button type="button" className={g.textBtn} onClick={() => setPhase("addition")}>
        {TOURNEE.end} : voir l'addition
      </button>
    </Screen>
  );
}
