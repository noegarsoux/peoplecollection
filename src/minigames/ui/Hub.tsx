"use client";
/** L'accueil de la salle : le défi du jour, les jeux, ce qui se passe en direct, la carte de fidélité. */
import { useMemo } from "react";
import type { ReactNode } from "react";
import { APERO, GAMES, HL, HUB, fill } from "../copy";
import { MINIGAMES as C } from "../config";
import { Coins, Notice, duration, useNow, useRoom } from "./room";
import { call } from "./api";
import { fx } from "./fx";
import s from "./room.module.css";

const ICONS: Record<string, ReactNode> = {
  hl: <path d="M7 14l5-6 5 6M7 20l5-6 5 6" transform="translate(0 -3)" />,
  potes: (
    <>
      <path d="M9.2 9a3 3 0 115 2.2c-.9.7-1.7 1.3-1.7 2.6" />
      <circle cx="12.5" cy="17.6" r=".6" fill="currentColor" />
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    </>
  ),
  robot: (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5.5 5.5" />
    </>
  ),
  ring: (
    <>
      <path d="M4 8h16M4 12h16M4 16h16" />
      <path d="M6 5v14M18 5v14" />
    </>
  ),
  arena: (
    <>
      <path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.4 9.300l6-.7z" />
    </>
  ),
  tournoi: (
    <>
      <path d="M7 4h10v4a5 5 0 01-10 0z" />
      <path d="M7 6H4c0 3 1.500 4.500 3.500 5M17 6h3c0 3-1.500 4.500-3.500 5M12 13v4M8.500 20h7M10 17h4" />
    </>
  ),
  pli: (
    <>
      <rect x="4" y="6" width="9" height="13" rx="2" transform="rotate(-8 8.500 12.500)" />
      <rect x="11" y="5" width="9" height="13" rx="2" transform="rotate(8 15.500 11.500)" />
    </>
  ),
  flash: <path d="M13 2L5 13.500h6L10 22l8.500-12h-6z" />,
  tournee: (
    <>
      <path d="M6 4h12l-1.500 9a4.500 4.500 0 01-9 0z" />
      <path d="M12 17.500V21M8.500 21h7M6.600 8h10.800" />
    </>
  ),
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function Tile({ id, to, tag, live, wide }: { id: keyof typeof GAMES; to: string; tag?: ReactNode; live?: boolean; wide?: boolean }) {
  const { go } = useRoom();
  const g = GAMES[id];
  return (
    <button
      className={s.tile}
      data-wide={wide ? "" : undefined}
      data-live={live ? "" : undefined}
      onClick={() => {
        fx.tap();
        go(to);
      }}
    >
      <span className={s.tileIcon}>
        <Icon name={id} />
      </span>
      <b>{g.name}</b>
      <span className={s.tilePitch}>{g.pitch}</span>
      {tag && <span className={s.tileTag}>{tag}</span>}
    </button>
  );
}

const ago = (now: number, at: number) => {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.round(h / 24)} j`;
};

export default function Hub() {
  const room = useRoom();
  const { state, go } = room;
  const now = useNow(1000);
  const tagline = useMemo(() => HUB.taglines[Math.floor(Math.random() * HUB.taglines.length)], []);
  const express = state.fights.find((f) => f.kind === "express" && f.status !== "resolved");
  const slot = state.fights.find((f) => f.kind === "creneau" && f.status === "open");
  const tournament = state.tournaments.find((t) => t.status === "attente" || t.status === "draft" || t.status === "direct");
  const left = state.loyalty.target - state.loyalty.stamps;

  async function setOptOut(optOut: boolean) {
    try {
      const res = await call<{ message: string }>(room.gid, "prefs", { optOut });
      room.say(res.message);
      await room.refresh();
    } catch (e) {
      room.say((e as Error).message);
    }
  }

  return (
    <>
      <header className={s.hero}>
        <div className={s.heroBar}>
          <a className={s.back} href="/" aria-label="Retour au jeu">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </a>
          <Coins n={state.me.coins} />
        </div>
        <h1 className={s.neon}>{HUB.name}</h1>
        <p className={s.tagline}>{tagline}</p>
      </header>

      <main className={s.wrap}>
        {!state.pool.enough ? (
          <Notice>
            {fill(HUB.closed, { n: C.pool.minCards, p: C.pool.minPeople })}
            <div className={s.actions}>
              <a className="btn" href="/">
                Aller prendre des photos
              </a>
            </div>
          </Notice>
        ) : (
          <>
            {express && (
              <button className={s.live} onClick={() => go(`/ring/${express.id}`)}>
                <span className={s.liveDot} />
                <span>
                  <b>Combat express : {express.title}</b>
                  <small>{express.status === "open" ? `Encore ${duration(express.closesAt - now)} pour parier` : "Les jeux sont faits, le combat commence"}</small>
                </span>
              </button>
            )}
            {tournament && (
              <button className={s.live} onClick={() => go(`/tournoi/${tournament.id}`)}>
                <span className={s.liveDot} />
                <span>
                  <b>Tournoi « {tournament.name} »</b>
                  <small>
                    {tournament.status === "attente"
                      ? `Inscriptions ouvertes : ${tournament.entrants.length} sur ${tournament.size}`
                      : tournament.status === "draft"
                        ? "Draft en cours"
                        : "En direct, paris ouverts sur chaque match"}
                  </small>
                </span>
              </button>
            )}

            <section className={s.daily}>
              <div className={s.dailyHead}>
                <span className={s.kicker}>Défi du jour</span>
                <b>{GAMES.hl.name} : la série du jour</b>
              </div>
              {state.daily.played ? (
                <>
                  <p>
                    {state.daily.myScore === null ? "Tu as une tentative en cours." : `Ta série : ${state.daily.myScore}.`} {HL.dailyDone}
                  </p>
                  {state.daily.board.length > 0 && (
                    <ol className={s.rank}>
                      {state.daily.board.slice(0, 5).map((e, i) => (
                        <li key={e.uid} data-me={e.uid === state.me.id ? "" : undefined}>
                          <i>{i + 1}</i>
                          <span>{e.username}</span>
                          <b>{e.score}</b>
                        </li>
                      ))}
                    </ol>
                  )}
                </>
              ) : (
                <>
                  <p>
                    La même série pour tout le groupe, une seule tentative. {C.hl.dailyPlayBonus} jetons pour jouer, {C.hl.dailyWinnerBonus} de plus demain pour la meilleure série.
                  </p>
                  <button className="btn block" onClick={() => go("/hl/defi")}>
                    Tenter ma chance
                  </button>
                </>
              )}
              {state.daily.yesterday && (
                <p className={s.small}>
                  Hier : {state.daily.yesterday.username} l'emporte avec une série de {state.daily.yesterday.score}.
                </p>
              )}
            </section>

            <h2 className={s.h2}>En solo</h2>
            <div className={s.tiles}>
              <Tile id="hl" to="/hl" tag={state.records.hl ? `Record : ${state.records.hl.username}, ${state.records.hl.score}` : "Aucun record"} />
              <Tile id="potes" to="/quiz/potes" tag={state.records.potes ? `Record : ${state.records.potes.score} pts` : "Aucun record"} />
              <Tile id="robot" to="/quiz/robot" tag={state.records.robot ? `Record : ${state.records.robot.score} pts` : "Aucun record"} />
              <Tile id="arena" to="/arene" tag={state.arena ? "Passage en cours" : !state.pool.arena ? `Dès ${C.arena.minCards} cartes` : state.day.arenaFree ? "Entrée offerte" : state.day.arenaRuns >= state.day.arenaMax ? "Fermée jusqu'à 6 h" : `Entrée : ${C.arena.fee} jetons`} live={state.day.arenaFree && state.pool.arena} />
            </div>

            <h2 className={s.h2}>Tout le groupe</h2>
            <div className={s.tiles}>
              <Tile id="ring" to="/ring" tag={express ? "Combat express en cours" : slot ? `×${slot.odds[0].toFixed(2)} contre ×${slot.odds[1].toFixed(2)}` : "Guichet ouvert"} live={!!express} />
              <Tile id="tournoi" to={tournament ? `/tournoi/${tournament.id}` : "/tournoi"} tag={tournament ? (tournament.status === "attente" ? "Inscriptions ouvertes" : "En direct") : "Ouvrir un tournoi"} live={!!tournament} />
            </div>

            <h2 className={s.h2}>Autour d'un seul téléphone</h2>
            <div className={s.tiles}>
              <Tile id="pli" to="/pli" tag="2 joueurs" />
              <Tile id="flash" to="/flash" tag="2 joueurs" />
              <Tile id="tournee" to="/tournee" tag={room.apero ? "Mode apéro" : "Version sans alcool"} wide />
            </div>

            <section className={s.loyalty}>
              <div className={s.dailyHead}>
                <span className={s.kicker}>Carte de fidélité</span>
                <b>{left === 1 ? "Encore une partie" : `Encore ${left} parties`} et la maison lâche {state.loyalty.coins} jetons</b>
              </div>
              <div className={s.stamps} aria-label={`${state.loyalty.stamps} cases sur ${state.loyalty.target}`}>
                {Array.from({ length: state.loyalty.target }, (_, i) => (
                  <i key={i} data-on={i < state.loyalty.stamps ? "" : undefined} />
                ))}
              </div>
              <p className={s.small}>
                Une case par partie terminée, {state.loyalty.perDay} par jour au plus ({state.loyalty.today} aujourd'hui).
                {state.loyalty.completed > 0 ? ` Cartes déjà remplies : ${state.loyalty.completed}.` : ""}
              </p>
            </section>

            <section className={s.meters}>
              <div>
                <span>Gains solo du jour</span>
                <b>
                  {state.day.arcadeEarned} / {state.day.arcadeCap}
                </b>
                <i>
                  <u style={{ width: `${Math.min(100, (state.day.arcadeEarned / state.day.arcadeCap) * 100)}%` }} />
                </i>
              </div>
              <div>
                <span>Mises du jour</span>
                <b>
                  {state.day.stakes} / {state.day.stakeCap}
                </b>
                <i>
                  <u style={{ width: `${Math.min(100, (state.day.stakes / state.day.stakeCap) * 100)}%` }} />
                </i>
              </div>
            </section>

            <button className={s.linkRow} onClick={() => go("/classements")}>
              <b>Classements et records</b>
              <span>Qui tient la salle, qui la finance</span>
            </button>

            {state.journal.length > 0 && (
              <>
                <h2 className={s.h2}>Le journal de la salle</h2>
                <ul className={s.journal}>
                  {state.journal.slice(0, 10).map((j) => (
                    <li key={j.id}>
                      <span>{j.text}</span>
                      <time>{ago(now, j.at)}</time>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        <h2 className={s.h2}>Réglages</h2>
        <div className={s.settings}>
          <label>
            <span>
              <b>{APERO.title}</b>
              <small>Affiche une conséquence à boire à la fin des parties. Réservé aux adultes, jamais obligatoire.</small>
            </span>
            <input type="checkbox" role="switch" checked={room.apero} onChange={(e) => room.setApero(e.target.checked)} />
          </label>
          <label>
            <span>
              <b>Sons et vibrations</b>
              <small>Pour les voisins de canapé qui dorment.</small>
            </span>
            <input type="checkbox" role="switch" checked={room.sound} onChange={(e) => room.setSound(e.target.checked)} />
          </label>
          <label>
            <span>
              <b>Garder mes cartes hors des mini-jeux</b>
              <small>Les cartes où tu apparais ne sortent plus dans les quiz, les paris et les tournois.</small>
            </span>
            <input type="checkbox" role="switch" checked={state.prefs.optOut} onChange={(e) => void setOptOut(e.target.checked)} />
          </label>
        </div>
        <p className={s.legal}>Les jetons sont fictifs : aucun argent réel n'entre ni ne sort de cette salle.</p>
      </main>
    </>
  );
}
