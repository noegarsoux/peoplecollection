"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  PartyAwards,
  PartyDropCard,
  PartyPodium,
  PartyProblem,
  formatClock,
  formatCountdown,
  formatDay,
  phaseOf,
  spokenCountdown,
  useNow,
  usePartyState,
} from "@/src/social/ui/Party";
import "@/src/social/ui/party.css";

/** Écran géant : à projeter sur la télé de la soirée. Rien à cliquer, tout se met à jour tout seul. */
export default function PartyScreenPage() {
  const { id } = useParams<{ id: string }>();
  const { state, error, skew } = usePartyState(id);
  const now = useNow(skew);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);

  if (!state) {
    return (
      <div className="pty-screen pty-screen-center">
        {error ? (
          <PartyProblem error={error} dark />
        ) : (
          <p className="pty-screen-wait" role="status">
            On allume les projecteurs…
          </p>
        )}
      </div>
    );
  }

  const { party } = state;
  const phase = phaseOf(party, now);
  const ended = party.status === "ended";
  const scheduled = party.status === "scheduled";
  const top = state.scoreboard.slice(0, 5);
  const featured = state.drops[0];
  const editionPct = party.editionSize ? Math.min(100, (state.minted / party.editionSize) * 100) : 0;
  const editionLeft = Math.max(0, party.editionSize - state.minted);
  // Les défis flash en cours d'abord, puis les défis de la soirée ; l'écran en montre 5 au plus.
  const challenges = [
    ...state.challenges.filter((c) => c.kind === "flash" && (c.endsAt ?? 0) > now),
    ...state.challenges.filter((c) => c.kind !== "flash"),
  ].slice(0, 5);
  const joinUrl = `${origin.replace(/^https?:\/\//, "")}/soiree?code=${party.code}`;
  const moments = state.moments.slice(0, 10);

  return (
    <div className={`pty-screen pty-screen-${party.status}`}>
      <div className="pty-screen-glow" aria-hidden="true" />

      <header className="pty-s-head">
        <div className="pty-s-title">
          <p className="pty-s-kicker">
            {state.group.name} · {state.attendees.length} invité·e{state.attendees.length > 1 ? "s" : ""}
          </p>
          <h1>{party.name}</h1>
          {party.theme && <p className="pty-s-theme">{party.theme}</p>}
        </div>
        <div className="pty-s-clock">
          {ended ? (
            <b>Terminée</b>
          ) : (
            <>
              <span>{phase.countdownLabel}</span>
              <b role="timer" aria-label={`${phase.countdownLabel} ${spokenCountdown(phase.remaining)}`}>
                {formatCountdown(phase.remaining)}
              </b>
            </>
          )}
        </div>
        {!ended && (
          <div className="pty-s-join">
            <span>Pour jouer, entre le code</span>
            <b className="pty-s-code">{party.code}</b>
            <span className="pty-s-url">{joinUrl}</span>
          </div>
        )}
      </header>

      {ended ? (
        <main className="pty-s-final">
          <h2>Remise des trophées</h2>
          <PartyPodium entries={state.scoreboard} />
          {party.awards ? <PartyAwards awards={party.awards} /> : <p className="pty-empty">Le jury délibère…</p>}
        </main>
      ) : scheduled ? (
        <main className="pty-s-soon">
          <p>La soirée commence</p>
          <b>
            {formatDay(party.startsAt)} à {formatClock(party.startsAt)}
          </b>
          <p className="pty-s-soon-hint">
            Sors ton téléphone, entre le code {party.code} et prépare ta pellicule : les {party.editionSize} premières cartes seront numérotées.
          </p>
        </main>
      ) : (
        <main className="pty-s-grid">
          <section className="pty-s-panel pty-s-rank" aria-labelledby="pty-s-rank-title">
            <h2 id="pty-s-rank-title">Classement</h2>
            {top.length ? (
              <ol aria-live="polite">
                {top.map((e) => (
                  <li key={e.userId} className={e.rank <= 3 && e.score > 0 ? `pty-s-top${e.rank}` : undefined}>
                    <span className="pty-s-rank-n">{e.rank}</span>
                    <span className="pty-s-rank-name">{e.username}</span>
                    <b>{e.score}</b>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="pty-empty">Qui ouvre le bal ?</p>
            )}
          </section>

          <section className="pty-s-panel pty-s-drop" aria-labelledby="pty-s-drop-title">
            <h2 id="pty-s-drop-title">Dernier drop</h2>
            {featured ? (
              // La clé relance l'animation de chute à chaque nouvelle carte.
              <div className="pty-s-drop-stage" key={featured.cardId}>
                <PartyDropCard drop={featured} className="pty-fall" />
                <p className="pty-s-drop-caption">
                  {featured.edition.gold ? "Édition or" : "Édition limitée"} n° {featured.edition.number} pour <b>{featured.ownerName}</b>
                </p>
              </div>
            ) : (
              <p className="pty-empty">La première capture de la soirée sera en or. À vos téléphones !</p>
            )}
            <div className="pty-s-gauge">
              <div className="pty-s-gauge-head">
                <span>Édition limitée</span>
                <b>
                  {state.minted} / {party.editionSize}
                </b>
              </div>
              <div className="pty-track pty-track-gold" role="progressbar" aria-label="Édition limitée" aria-valuemin={0} aria-valuemax={party.editionSize} aria-valuenow={state.minted}>
                <i style={{ width: `${editionPct}%` }} />
              </div>
              <span className="pty-s-gauge-left">
                {editionLeft === 0 ? "Édition épuisée !" : editionLeft === 1 ? "Plus qu'une : elle sera en or" : `Encore ${editionLeft} à saisir, la dernière sera en or`}
              </span>
            </div>
          </section>

          <section className="pty-s-panel pty-s-ch" aria-labelledby="pty-s-ch-title">
            <h2 id="pty-s-ch-title">Défis en cours</h2>
            <ul>
              {challenges.map((ch) => {
                const flash = ch.kind === "flash";
                return (
                  <li key={ch.id} className={flash ? "pty-s-ch-flash" : undefined}>
                    <div className="pty-s-ch-text">
                      <b>{ch.title}</b>
                      <p>{ch.description}</p>
                    </div>
                    <div className="pty-s-ch-side">
                      <span className="pty-s-ch-points">
                        {flash && <span className="pty-s-ch-timer">{formatCountdown((ch.endsAt ?? 0) - now)}</span>}+{ch.points}
                      </span>
                      {ch.winners.length ? (
                        <span className="pty-s-ch-win">
                          1er : <b>{ch.winners[0].username}</b>
                          {ch.winners.length > 1 ? ` +${ch.winners.length - 1}` : ""}
                        </span>
                      ) : (
                        <span className="pty-s-ch-win pty-s-ch-open">+{ch.firstBonus} au 1er</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </main>
      )}

      <footer className="pty-s-ticker" aria-label="Moments forts">
        {moments.length ? (
          <div className="pty-s-ticker-move" style={{ animationDuration: `${Math.max(30, moments.length * 9)}s` }}>
            {[0, 1].map((copy) => (
              <ul key={copy} aria-hidden={copy === 1 ? true : undefined}>
                {moments.map((m, i) => (
                  <li key={`${m.at}-${i}`}>
                    <span aria-hidden="true">{m.emoji}</span> {m.text}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        ) : (
          <p className="pty-s-ticker-empty">{ended ? "Merci d'être venu·es !" : "Les moments forts de la soirée défileront ici."}</p>
        )}
      </footer>
    </div>
  );
}
