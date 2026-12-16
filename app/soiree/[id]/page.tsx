"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appHref } from "@/components/nav";
import { type ClientCard, TCard, api, timeAgo } from "@/components/ui";
import { rarityOf } from "@/lib/game";
import {
  type ApiError,
  PartyAwards,
  PartyDropCard,
  PartyEditionGauge,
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
import type { ChallengeStatus, PartyState } from "@/src/social/types";
import "@/src/social/ui/party.css";

// Durée maximale d'une soirée côté serveur (PARTY_MAX_HOURS).
const MAX_HOURS = 14;

type Notice = { kind: "ok" | "error"; text: string };
type BaseState = { me: { id: string; username: string }; cards: ClientCard[] };

export default function PartyPage() {
  const { id } = useParams<{ id: string }>();
  const { state, error, skew, refresh } = usePartyState(id);
  const now = useNow(skew);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [base, setBase] = useState<BaseState | null>(null);

  const groupId = state?.group.id;
  const loadBase = useCallback(async () => {
    if (!groupId) return;
    try {
      setBase(await api<BaseState>(`state?g=${encodeURIComponent(groupId)}`));
    } catch {
      // Pas bloquant : seules les preuves des défis flash en ont besoin.
    }
  }, [groupId]);
  useEffect(() => {
    loadBase();
  }, [loadBase]);

  /** Lance une action, affiche le résultat, puis rafraîchit l'état. */
  const run = useCallback(
    async (key: string, fn: () => Promise<string | void>) => {
      setBusy(key);
      setNotice(null);
      try {
        const text = await fn();
        if (text) setNotice({ kind: "ok", text });
        await refresh();
        return true;
      } catch (e) {
        setNotice({ kind: "error", text: (e as ApiError).status === 401 ? "Ta session a expiré : reconnecte-toi depuis l'accueil." : (e as Error).message });
        return false;
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  // Les cartes proposées comme preuve dont on n'a pas encore le détail (vue hôte).
  const cardsById = useMemo(() => new Map((base?.cards ?? []).map((c) => [c.id, c])), [base]);
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!state || !base) return;
    const missing = state.challenges.flatMap((c) => c.submissions ?? []).filter((s) => !cardsById.has(s.cardId) && !asked.current.has(s.cardId));
    if (!missing.length) return;
    missing.forEach((s) => asked.current.add(s.cardId));
    loadBase();
  }, [state, base, cardsById, loadBase]);

  if (!state) {
    if (error) return <PartyProblem error={error} />;
    return (
      <div className="pty-loading" role="status">
        <span className="pty-spinner" aria-hidden="true" />
        On pousse la porte de la soirée…
      </div>
    );
  }
  if (error && (error.status === 401 || error.status === 403 || error.status === 404)) return <PartyProblem error={error} />;

  const { party } = state;
  const live = party.status === "live";
  const ended = party.status === "ended";
  const phase = phaseOf(party, now);
  const meId = base?.me.id ?? null;
  const names = new Map(state.attendees.map((a) => [a.userId, a.username]));
  const flash = state.challenges.filter((c) => c.kind === "flash");
  const classic = state.challenges.filter((c) => c.kind !== "flash");
  const myRank = meId ? state.scoreboard.find((e) => e.userId === meId) : undefined;

  const join = () =>
    run("join", async () => {
      const res = await api<{ refilled: boolean }>("social/parties/join", { body: { partyId: party.id } });
      return res.refilled ? "Tu y es ! Cadeau d'arrivée : ta pellicule est rechargée à bloc." : "Tu y es ! À toi de jouer.";
    });

  return (
    <div className="pty-page">
      <header className={`pty-hero pty-hero-${party.status}`}>
        <div className="pty-hero-top">
          <a className="pty-hero-link" href={appHref(groupId, "qg/soirees")}>
            ← Retour au jeu
          </a>
          <span className={`pty-status pty-status-${party.status}`}>
            {live && <i aria-hidden="true" />}
            {phase.label}
          </span>
        </div>
        <p className="pty-kicker">Soirée · {state.group.name}</p>
        <h1>{party.name}</h1>
        {party.theme && <p className="pty-theme">{party.theme}</p>}
        <div className="pty-hero-grid">
          <div className="pty-hero-box">
            {ended ? (
              <>
                <span className="pty-hero-label">Terminée</span>
                <b className="pty-hero-big">{formatClock(party.endedAt ?? party.endsAt)}</b>
              </>
            ) : (
              <>
                <span className="pty-hero-label">{phase.countdownLabel}</span>
                <b className="pty-hero-big" role="timer" aria-label={`${phase.countdownLabel} ${spokenCountdown(phase.remaining)}`}>
                  {formatCountdown(phase.remaining)}
                </b>
                {party.status === "scheduled" && (
                  <span className="pty-hero-sub">
                    {formatDay(party.startsAt)} à {formatClock(party.startsAt)}
                  </span>
                )}
              </>
            )}
          </div>
          <div className="pty-hero-box">
            <span className="pty-hero-label">Code de la soirée</span>
            <b className="pty-hero-big pty-code">{party.code}</b>
            <span className="pty-hero-sub">
              {state.attendees.length} invité·e{state.attendees.length > 1 ? "s" : ""}
            </span>
          </div>
        </div>
      </header>

      <main className="pty-main">
        {error && (
          <p className="error" role="alert">
            Connexion capricieuse, on réessaie… ({error.message})
          </p>
        )}
        {notice && (
          <p className={notice.kind === "ok" ? "ok" : "error"} role={notice.kind === "ok" ? "status" : "alert"}>
            {notice.text}
          </p>
        )}

        {!state.attending && !ended && (
          <section className="pty-cta">
            <div>
              <h2>Tu viens ?</h2>
              <p>{party.refillFilms ? "Pellicule rechargée à l'arrivée, défis et cartes numérotées à la clé." : "Défis, classement et cartes numérotées à la clé."}</p>
            </div>
            <button className="btn" onClick={join} disabled={busy === "join"}>
              {busy === "join" ? "Une seconde…" : "J'y suis !"}
            </button>
          </section>
        )}

        {ended && (
          <section className="pty-ceremony" aria-labelledby="pty-ceremony-title">
            <p className="pty-kicker">Remise des prix</p>
            <h2 id="pty-ceremony-title">Les trophées de la soirée</h2>
            <PartyPodium entries={state.scoreboard} />
            {party.awards ? <PartyAwards awards={party.awards} /> : <p className="pty-empty">Le jury délibère…</p>}
          </section>
        )}

        {state.me && (
          <section className="pty-me" aria-label="Mes points">
            <div className="pty-me-score">
              <b>{state.me.points}</b>
              <span>points{myRank ? ` · ${myRank.rank === 1 ? "1re place" : `${myRank.rank}e place`}` : ""}</span>
            </div>
            <dl className="pty-me-stats">
              <Stat label="Captures" value={state.me.progress.captures} />
              <Stat label="Personnes" value={state.me.progress.distinct} />
              <Stat label="Holos" value={state.me.progress.holo} />
              <Stat label="Échanges" value={state.me.progress.trades} />
              <Stat label="Victoires" value={state.me.progress.battleWins} />
              <Stat label="Fois en photo" value={state.me.progress.gotCaptured} />
              <Stat label="Meilleure carte" value={state.me.progress.bestRarity ? rarityOf(state.me.progress.bestRarity).label : "—"} />
            </dl>
          </section>
        )}

        {state.isHost && !ended && (
          <HostPanel state={state} now={now} busy={busy} run={run} names={names} cardsById={cardsById} />
        )}

        {flash.length > 0 && (
          <section aria-labelledby="pty-flash-title">
            <h2 id="pty-flash-title" className="pty-h2">
              Défis flash
            </h2>
            <div className="pty-list">
              {flash.map((ch) => (
                <FlashCard key={ch.id} ch={ch} state={state} now={now} meId={meId} cards={base?.cards ?? null} loadBase={loadBase} busy={busy} run={run} />
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="pty-ch-title">
          <h2 id="pty-ch-title" className="pty-h2">
            {party.status === "scheduled" ? "Défis au programme" : "Défis de la soirée"}
          </h2>
          <div className="pty-list">
            {classic.map((ch) => (
              <ChallengeCard key={ch.id} ch={ch} attending={state.attending} />
            ))}
          </div>
        </section>

        <section aria-labelledby="pty-ed-title">
          <h2 id="pty-ed-title" className="pty-h2">
            Édition limitée
          </h2>
          <div className="pty-panel">
            <PartyEditionGauge minted={state.minted} total={party.editionSize} />
            <p className="pty-hint">
              Les {party.editionSize} premières cartes capturées pendant la soirée sont numérotées. La n° 1 et la n° {party.editionSize} sont en or (+10 points).
            </p>
          </div>
          {state.drops.length > 0 ? (
            <div className="pty-drops">
              {state.drops.map((d) => (
                <PartyDropCard key={d.cardId} drop={d} />
              ))}
            </div>
          ) : (
            <p className="pty-empty">{ended ? "Aucune carte numérotée ce soir-là." : "Aucune carte numérotée pour l'instant : la première capture décroche l'or."}</p>
          )}
        </section>

        <section aria-labelledby="pty-rank-title">
          <h2 id="pty-rank-title" className="pty-h2">
            {ended ? "Classement final" : "Classement en direct"}
          </h2>
          {state.scoreboard.length ? (
            <ol className="pty-board" aria-live="polite" aria-relevant="all">
              {state.scoreboard.map((e) => (
                <li key={e.userId} className={`pty-board-row${e.userId === meId ? " pty-board-me" : ""}${e.rank <= 3 && e.score > 0 ? ` pty-board-top${e.rank}` : ""}`}>
                  <span className="pty-board-rank">{e.rank}</span>
                  <span className="pty-board-name">
                    {e.username}
                    {e.userId === meId && <span className="pty-tag">toi</span>}
                    {e.userId === party.hostId && <span className="pty-tag pty-tag-host">hôte</span>}
                  </span>
                  <b className="pty-board-score">{e.score} pts</b>
                </li>
              ))}
            </ol>
          ) : (
            <p className="pty-empty">Personne n'est encore arrivé.</p>
          )}
        </section>

        <section aria-labelledby="pty-mom-title">
          <h2 id="pty-mom-title" className="pty-h2">
            Moments forts
          </h2>
          {state.moments.length ? (
            <ul className="pty-moments">
              {state.moments.map((m, i) => (
                <li key={`${m.at}-${i}`}>
                  <span className="pty-moment-emoji" aria-hidden="true">
                    {m.emoji}
                  </span>
                  <span>
                    {m.text}
                    <small>{timeAgo(m.at)}</small>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="pty-empty">Rien à signaler… pour l'instant.</p>
          )}
        </section>

        <nav className="pty-links" aria-label="Autres écrans">
          <a className="btn dark" href={`/soiree/${party.id}/ecran`} target="_blank" rel="noreferrer">
            Ouvrir l'écran géant
          </a>
          <a className="btn ghost" href={appHref(groupId, "qg/soirees")}>
            Retour au jeu
          </a>
        </nav>
      </main>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Winners({ ch }: { ch: ChallengeStatus }) {
  if (!ch.winners.length) return <p className="pty-ch-nobody">Personne n'a encore réussi : le bonus de +{ch.firstBonus} attend preneur.</p>;
  return (
    <ul className="pty-winners" aria-label="Gagnant·es">
      {ch.winners.map((w, i) => (
        <li key={w.userId} className={i === 0 ? "pty-winner-first" : undefined}>
          {w.username}
          {i === 0 && <span className="pty-first-badge">premier +{ch.firstBonus}</span>}
        </li>
      ))}
    </ul>
  );
}

function ChallengeCard({ ch, attending }: { ch: ChallengeStatus; attending: boolean }) {
  const pct = ch.target ? Math.min(100, (ch.progress / ch.target) * 100) : 0;
  return (
    <article className={`pty-ch${ch.done ? " pty-ch-done" : ""}`}>
      <div className="pty-ch-head">
        <h3>{ch.title}</h3>
        <span className="pty-points">+{ch.points} pts</span>
      </div>
      <p className="pty-ch-desc">{ch.description}</p>
      {attending && (
        <div className="pty-ch-progress">
          <div className="pty-track" role="progressbar" aria-label={`Ma progression : ${ch.title}`} aria-valuemin={0} aria-valuemax={ch.target} aria-valuenow={ch.progress}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <span>{ch.done ? "Réussi !" : `${ch.progress} / ${ch.target}`}</span>
        </div>
      )}
      <Winners ch={ch} />
    </article>
  );
}

type Run = (key: string, fn: () => Promise<string | void>) => Promise<boolean>;

function FlashCard({
  ch,
  state,
  now,
  meId,
  cards,
  loadBase,
  busy,
  run,
}: {
  ch: ChallengeStatus;
  state: PartyState;
  now: number;
  meId: string | null;
  cards: ClientCard[] | null;
  loadBase: () => Promise<void>;
  busy: string | null;
  run: Run;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const remaining = (ch.endsAt ?? 0) - now;
  const active = remaining > 0 && state.party.status === "live";
  const mine = meId ? ch.submissions?.find((s) => s.userId === meId) : undefined;
  const eligible = (cards ?? []).filter((c) => c.creatorId === meId && c.createdAt >= ch.createdAt).sort((a, b) => b.createdAt - a.createdAt);
  const key = `submit:${ch.id}`;

  const toggle = () => {
    if (!open) loadBase(); // les cartes capturées depuis le dernier chargement
    setOpen(!open);
  };
  const send = async () => {
    if (!picked) return;
    const ok = await run(key, async () => {
      await api(`social/parties/${state.party.id}/submit`, { body: { challengeId: ch.id, cardId: picked } });
      return "Preuve envoyée ! L'hôte va trancher.";
    });
    if (ok) {
      setOpen(false);
      setPicked(null);
    }
  };

  return (
    <article className={`pty-ch pty-flash${active ? " pty-flash-active" : ""}${ch.done ? " pty-ch-done" : ""}`}>
      <div className="pty-ch-head">
        <h3>{ch.title}</h3>
        <span className="pty-points">+{ch.points} pts</span>
      </div>
      <p className="pty-ch-desc">{ch.description}</p>
      <p className="pty-flash-timer">
        {active ? (
          <>
            Encore{" "}
            <b role="timer" aria-label={spokenCountdown(remaining)}>
              {formatCountdown(remaining)}
            </b>
          </>
        ) : (
          "Défi terminé"
        )}
      </p>
      <Winners ch={ch} />

      {state.attending && (
        <div className="pty-flash-me">
          {ch.done ? (
            <p className="ok">Validé par l'hôte : les points sont à toi !</p>
          ) : mine ? (
            <p className="pty-pending">Preuve envoyée, l'hôte délibère…</p>
          ) : null}
          {active && !ch.done && (
            <button className="btn small" onClick={toggle} aria-expanded={open}>
              {open ? "Fermer" : mine ? "Changer de preuve" : "Proposer une preuve"}
            </button>
          )}
          {open && active && !ch.done && (
            <div className="pty-proof">
              {cards === null || meId === null ? (
                <p className="muted small">Chargement de tes cartes…</p>
              ) : eligible.length === 0 ? (
                <p className="muted small">
                  Aucune carte capturée depuis le lancement du défi. <a href={appHref(state.group.id, "capturer")}>Va capturer ta preuve</a>, puis reviens ici.
                </p>
              ) : (
                <>
                  <p className="small" id={`pty-proof-${ch.id}`}>
                    Choisis la carte qui prouve ton exploit :
                  </p>
                  <div className="pty-proof-grid" role="group" aria-labelledby={`pty-proof-${ch.id}`}>
                    {eligible.map((c) => (
                      <TCard key={c.id} card={c} selected={picked === c.id} onClick={() => setPicked(c.id)} />
                    ))}
                  </div>
                  <button className="btn block" onClick={send} disabled={!picked || busy === key}>
                    {busy === key ? "Envoi…" : "Envoyer à l'hôte"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function HostPanel({
  state,
  now,
  busy,
  run,
  names,
  cardsById,
}: {
  state: PartyState;
  now: number;
  busy: string | null;
  run: Run;
  names: Map<string, string>;
  cardsById: Map<string, ClientCard>;
}) {
  const { party } = state;
  const live = party.status === "live";
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [points, setPoints] = useState("25");
  const [duration, setDuration] = useState("15");

  const canExtend = party.endsAt < party.startsAt + MAX_HOURS * 3_600_000;
  const activeFlash = party.challenges.filter((c) => c.kind === "flash" && (c.endsAt ?? 0) > now).length;
  // party.challenges plutôt que state.challenges : un défi flash expiré sans gagnant reste jugeable.
  const proposals = party.challenges
    .filter((c) => c.kind === "flash")
    .flatMap((c) => (c.submissions ?? []).map((s) => ({ ch: c, sub: s, approved: c.approved?.includes(s.userId) ?? false })))
    .sort((a, b) => Number(a.approved) - Number(b.approved) || a.sub.at - b.sub.at);
  const waiting = proposals.filter((p) => !p.approved).length;

  const judge = (challengeId: string, userId: string, approve: boolean) =>
    run(`judge:${challengeId}:${userId}`, async () => {
      await api(`social/parties/${party.id}/judge`, { body: { challengeId, userId, approve } });
      return approve ? `Validé pour ${names.get(userId) ?? "ce joueur"} !` : "Proposition refusée.";
    });

  const launch = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run("flash", async () => {
      await api(`social/parties/${party.id}/flash`, { body: { title, description, points: Number(points), durationMin: Number(duration) } });
      return "Défi flash lancé ! Annonce-le au micro.";
    });
    if (ok) {
      setTitle("");
      setDescription("");
    }
  };

  return (
    <section className="pty-host" aria-labelledby="pty-host-title">
      <div className="pty-host-head">
        <h2 id="pty-host-title">Régie de l'hôte</h2>
        {waiting > 0 && (
          <span className="pty-host-count">
            {waiting} preuve{waiting > 1 ? "s" : ""} à juger
          </span>
        )}
      </div>

      {proposals.length > 0 && (
        <ul className="pty-proposals">
          {proposals.map(({ ch, sub, approved }) => {
            const card = cardsById.get(sub.cardId);
            const key = `judge:${ch.id}:${sub.userId}`;
            const who = names.get(sub.userId) ?? "Quelqu'un";
            return (
              <li key={`${ch.id}:${sub.userId}`} className={approved ? "pty-proposal-ok" : undefined}>
                <div
                  className="pty-proposal-photo"
                  style={card?.photo && card.photo !== "hidden" ? { backgroundImage: `url("${card.photo}")` } : undefined}
                  role="img"
                  aria-label={card ? `Carte ${card.nickname}` : "Carte proposée"}
                />
                <div className="pty-proposal-body">
                  <b>{who}</b>
                  <span>
                    pour « {ch.title} »{card ? ` : ${card.nickname}, ${card.title}` : ""}
                  </span>
                  <div className="pty-proposal-actions">
                    {approved ? (
                      <>
                        <span className="pty-tag pty-tag-ok">validé</span>
                        <button className="btn ghost small" onClick={() => judge(ch.id, sub.userId, false)} disabled={busy === key}>
                          Retirer
                        </button>
                      </>
                    ) : (
                      <>
                        <button className="btn small" onClick={() => judge(ch.id, sub.userId, true)} disabled={busy === key} aria-label={`Valider la preuve de ${who}`}>
                          Valider
                        </button>
                        <button className="btn ghost small" onClick={() => judge(ch.id, sub.userId, false)} disabled={busy === key} aria-label={`Refuser la preuve de ${who}`}>
                          Refuser
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {live ? (
        <form className="pty-host-form" onSubmit={launch}>
          <h3>Lancer un défi flash</h3>
          <label>
            Titre
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={50} placeholder="La plus belle grimace" required minLength={3} />
          </label>
          <label>
            Description
            <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} placeholder="Capture la preuve et envoie-la à l'hôte !" />
          </label>
          <div className="pty-host-two">
            <label>
              Points
              <input type="number" inputMode="numeric" min={5} max={100} step={5} value={points} onChange={(e) => setPoints(e.target.value)} />
            </label>
            <label>
              Durée (minutes)
              <input type="number" inputMode="numeric" min={5} max={120} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </label>
          </div>
          <button className="btn" disabled={busy === "flash" || title.trim().length < 3 || activeFlash >= 3}>
            {busy === "flash" ? "Lancement…" : "Lancer le défi"}
          </button>
          {activeFlash >= 3 && <p className="muted small">3 défis flash tournent déjà : attends qu'un se termine.</p>}
        </form>
      ) : (
        <p className="muted small">Les défis flash se lancent une fois la soirée commencée.</p>
      )}

      <div className="pty-host-actions">
        <button
          className="btn ghost"
          disabled={busy === "extend" || !canExtend}
          onClick={() =>
            run("extend", async () => {
              await api(`social/parties/${party.id}/extend`, { body: { hours: 1 } });
              return "Soirée prolongée : la nuit est encore jeune.";
            })
          }
        >
          {canExtend ? "Prolonger d'1 h" : `Durée maximale atteinte (${MAX_HOURS} h)`}
        </button>
        {!confirmEnd ? (
          <button className="btn dark" onClick={() => setConfirmEnd(true)}>
            Terminer la soirée
          </button>
        ) : (
          <div className="pty-confirm" role="alertdialog" aria-labelledby="pty-confirm-title" aria-describedby="pty-confirm-text">
            <b id="pty-confirm-title">Terminer la soirée maintenant ?</b>
            <p id="pty-confirm-text">Les trophées seront remis et plus personne ne pourra marquer de points. Pas de retour en arrière.</p>
            <div className="pty-proposal-actions">
              <button
                className="btn"
                disabled={busy === "end"}
                autoFocus
                onClick={async () => {
                  await run("end", async () => {
                    await api(`social/parties/${party.id}/end`, { method: "POST" });
                    return "Soirée terminée : place à la remise des prix !";
                  });
                  setConfirmEnd(false);
                }}
              >
                {busy === "end" ? "Clôture…" : "Oui, terminer"}
              </button>
              <button className="btn ghost" onClick={() => setConfirmEnd(false)} disabled={busy === "end"}>
                Non, on continue
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
