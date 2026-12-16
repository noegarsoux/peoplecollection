"use client";
/** L'accueil de la salle : le défi du jour, les jeux, ce qui se passe en direct, la carte de fidélité. */
import { useMemo } from "react";
import type { ReactNode } from "react";
import { appHref } from "@/components/nav";
import { APERO, GAMES, HL, HUB, fill } from "../copy";
import { MINIGAMES as C } from "../config";
import { call } from "./api";
import { fx } from "./fx";
import { BackIcon, Btn, Coins, Heading, LinkBtn, Notice, RankList, Spark, Tag, Voice, duration, useNow, useRoom } from "./room";
import s from "./room.module.css";

function Tile({ id, no, to, tag, live, wide }: { id: keyof typeof GAMES; no: number; to: string; tag?: ReactNode; live?: boolean; wide?: boolean }) {
  const { go } = useRoom();
  const g = GAMES[id];
  return (
    <button
      type="button"
      className={s.tile}
      data-wide={wide ? "" : undefined}
      data-live={live ? "" : undefined}
      onClick={() => {
        fx.tap();
        go(to);
      }}
    >
      <span className={s.tileNo}>{String(no).padStart(2, "0")}</span>
      <b>{g.name}</b>
      <span className={s.tilePitch}>{g.pitch}</span>
      {tag && <span className={s.tileTag}>{tag}</span>}
    </button>
  );
}

const ago = (now: number, at: number) => {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return "à l'instant";
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} j`;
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

  const arenaTag = state.arena
    ? "Passage en cours"
    : !state.pool.arena
      ? `Dès ${C.arena.minCards} cartes`
      : state.day.arenaFree
        ? "Entrée offerte"
        : state.day.arenaRuns >= state.day.arenaMax
          ? "Fermée jusqu'à 6 h"
          : `Entrée : ${C.arena.fee} jetons`;

  return (
    <>
      <header className={s.hero}>
        <div className={s.heroBar}>
          <a className={s.back} href={room.home} aria-label="Retour au jeu">
            <BackIcon />
          </a>
          <Coins n={state.me.coins} />
        </div>
        <Tag tone="flash">Porte du fond · jetons fictifs</Tag>
        <h1 className={s.sign}>{HUB.name}</h1>
        <Voice big>{tagline}</Voice>
      </header>

      <main className={s.wrap}>
        {!state.pool.enough ? (
          <Notice>
            <p>{fill(HUB.closed, { n: C.pool.minCards, p: C.pool.minPeople })}</p>
            <div className={s.actions}>
              <LinkBtn href={appHref(room.gid, "capturer")}>Aller prendre des photos</LinkBtn>
            </div>
          </Notice>
        ) : (
          <>
            {express && (
              <button type="button" className={s.live} onClick={() => go(`/ring/${express.id}`)}>
                <span className={s.liveDot} />
                <span>
                  <b>Combat express : {express.title}</b>
                  <small>{express.status === "open" ? `Encore ${duration(express.closesAt - now)} pour parier` : "Les jeux sont faits, le combat commence"}</small>
                </span>
              </button>
            )}
            {tournament && (
              <button type="button" className={s.live} onClick={() => go(`/tournoi/${tournament.id}`)}>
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
              <Tag>Défi du jour</Tag>
              <h2>La série du jour</h2>
              {state.daily.played ? (
                <>
                  <p>
                    {state.daily.myScore === null ? "Tu as une tentative en cours." : `Ta série : ${state.daily.myScore}.`} {HL.dailyDone}
                  </p>
                  <RankList entries={state.daily.board} limit={5} />
                </>
              ) : (
                <>
                  <p>
                    {GAMES.hl.name}, la même série pour tout le groupe, une seule tentative. {C.hl.dailyPlayBonus} jetons pour jouer, {C.hl.dailyWinnerBonus} de plus demain pour la meilleure série.
                  </p>
                  <Btn kind="ink" block onClick={() => go("/hl/defi")}>
                    Tenter ma chance
                  </Btn>
                </>
              )}
              {state.daily.yesterday && (
                <p className={s.dailyFoot}>
                  Hier : {state.daily.yesterday.username} l'emporte avec une série de {state.daily.yesterday.score}.
                </p>
              )}
            </section>

            <Heading>En solo</Heading>
            <div className={s.tiles}>
              <Tile id="hl" no={1} to="/hl" tag={state.records.hl ? `Record : ${state.records.hl.username}, ${state.records.hl.score}` : "Aucun record"} />
              <Tile id="potes" no={2} to="/quiz/potes" tag={state.records.potes ? `Record : ${state.records.potes.score} pts` : "Aucun record"} />
              <Tile id="robot" no={3} to="/quiz/robot" tag={state.records.robot ? `Record : ${state.records.robot.score} pts` : "Aucun record"} />
              <Tile id="arena" no={4} to="/arene" tag={arenaTag} live={!!state.arena || (state.day.arenaFree && state.pool.arena)} />
            </div>

            <Heading>Tout le groupe</Heading>
            <div className={s.tiles}>
              <Tile id="ring" no={5} to="/ring" tag={express ? "Combat express en cours" : slot ? `×${slot.odds[0].toFixed(2)} contre ×${slot.odds[1].toFixed(2)}` : "Guichet ouvert"} live={!!express} />
              <Tile id="tournoi" no={6} to={tournament ? `/tournoi/${tournament.id}` : "/tournoi"} tag={tournament ? (tournament.status === "attente" ? "Inscriptions ouvertes" : "En direct") : "Ouvrir un tournoi"} live={!!tournament} />
            </div>

            <Heading>Autour d'un seul téléphone</Heading>
            <div className={s.tiles}>
              <Tile id="pli" no={7} to="/pli" tag="2 joueurs" />
              <Tile id="flash" no={8} to="/flash" tag="2 joueurs" />
              <Tile id="tournee" no={9} to="/tournee" tag={room.apero ? "Mode apéro" : "Version sans alcool"} wide />
            </div>

            <section className={s.loyalty} aria-label="Carte de fidélité">
              <header>
                <span>Carte de fidélité</span>
                <span>N° {String(state.loyalty.completed + 1).padStart(3, "0")}</span>
              </header>
              <b>
                {left === 1 ? "Encore une partie" : `Encore ${left} parties`} et la maison lâche {state.loyalty.coins} jetons
              </b>
              <div className={s.stamps} role="img" aria-label={`${state.loyalty.stamps} cases sur ${state.loyalty.target}`}>
                {Array.from({ length: state.loyalty.target }, (_, i) => (
                  <i key={i} data-on={i < state.loyalty.stamps ? "" : undefined} style={{ ["--tilt" as string]: `${((i * 37) % 31) - 15}deg` }}>
                    {i < state.loyalty.stamps ? <Spark /> : i + 1}
                  </i>
                ))}
              </div>
              <p>
                Une case par partie terminée, {state.loyalty.perDay} par jour au plus ({state.loyalty.today} aujourd'hui).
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

            <button type="button" className={s.linkRow} onClick={() => go("/classements")}>
              <span>
                <b>Classements et records</b>
                <small>Qui tient la salle, qui la finance</small>
              </span>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" aria-hidden="true">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>

            {state.journal.length > 0 && (
              <>
                <Heading>Le journal de la salle</Heading>
                <ul className={s.journal}>
                  {state.journal.slice(0, 10).map((j) => (
                    <li key={j.id}>
                      <time>{ago(now, j.at)}</time>
                      <span>{j.text}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}

        <Heading>Réglages</Heading>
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
              <small>À couper pour les voisins de canapé qui dorment.</small>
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
