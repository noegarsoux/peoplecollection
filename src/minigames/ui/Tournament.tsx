"use client";
/** Le Tournoi : salle d'attente, draft, direct à élimination avec paris sur chaque match, podium. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MINIGAMES as C } from "../config";
import { APERO, GAMES, TOURNAMENT, fill, plural } from "../copy";
import type { MatchView, TournamentMode, TournamentView } from "../types";
import { call, serverNow } from "./api";
import FightPoster, { useSeen } from "./FightPoster";
import { fx } from "./fx";
import Replay from "./Replay";
import { Btn, Heading, Notice, OfferRow, Screen, Tag, Thumb, TimerBar, Voice, duration, useNow, useRoom } from "./room";
import g from "./games.module.css";

/** Un match révélé depuis plus longtemps que ça n'est plus rejoué : on rattrape le direct. */
const LATE_MS = 30_000;
/** Durée visée pour la retransmission d'un match en direct. */
const REPLAY_MS = 14_000;

const MODES = Object.keys(TOURNAMENT.modes) as TournamentMode[];
const shareText = (size: number) => (C.tournament.split[size] ?? []).map((s) => `${String(Math.round(s * 1000) / 10).replace(".", ",")} %`).join(", ");

export default function Tournament({ id }: { id?: string }) {
  return id ? <Live id={id} /> : <Create />;
}

// ---------------------------------------------------------------------------
// Ouvrir un tournoi

function Create() {
  const room = useRoom();
  const { state } = room;
  const active = state.tournaments.find((t) => t.status === "attente" || t.status === "draft" || t.status === "direct");
  const suggestion = useMemo(() => TOURNAMENT.defaultNames[Math.floor(Math.random() * TOURNAMENT.defaultNames.length)], []);
  const [name, setName] = useState("");
  const [size, setSize] = useState<4 | 8>(4);
  const [fee, setFee] = useState<number>(state.me.coins >= 20 ? 20 : 0);
  const [mode, setMode] = useState<TournamentMode>("loterie");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ownsCards = room.cards.some((c) => c.ownerId === state.me.id);

  async function open() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const made = await call<TournamentView>(room.gid, "tournaments", { name: name.trim() || suggestion, size, fee, mode });
      fx.bell();
      void room.refresh();
      room.go(`/tournoi/${made.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Screen title={GAMES.tournoi.name} kicker="Tout le groupe">
      <section className={g.intro}>
        <Voice big>{GAMES.tournoi.pitch}</Voice>
        {active && (
          <Notice>
            <p>« {active.name} » est déjà en cours. Un tournoi à la fois.</p>
            <div className={g.row}>
              <Btn onClick={() => room.go(`/tournoi/${active.id}`)}>{active.status === "attente" ? "Voir les inscriptions" : "Suivre le direct"}</Btn>
            </div>
          </Notice>
        )}
      </section>

      {!active && (
        <form
          className={g.form}
          onSubmit={(e) => {
            e.preventDefault();
            void open();
          }}
        >
          <label className={g.field}>
            <span>Nom du tournoi</span>
            <input value={name} maxLength={C.tournament.maxNameLength} placeholder={suggestion} onChange={(e) => setName(e.target.value)} enterKeyHint="done" />
          </label>

          <div className={g.field}>
            <span>Équipes</span>
            <div className={g.seg} role="group" aria-label="Nombre d'équipes">
              {C.tournament.sizes.map((n) => (
                <button key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)}>
                  {n}
                </button>
              ))}
            </div>
            <small>
              {size === 4 ? "Deux demi-finales et une finale : cinq minutes à peine." : "Quarts, demies, finale : le format des grandes soirées."} Partage de la cagnotte : {shareText(size)}.
            </small>
          </div>

          <div className={g.field}>
            <span>Mise d'entrée</span>
            <div className={g.seg} role="group" aria-label="Mise d'entrée">
              {C.tournament.fees.map((n) => (
                <button key={n} type="button" aria-pressed={fee === n} disabled={n > state.me.coins} onClick={() => setFee(n)}>
                  {n === 0 ? "Gratuit" : n}
                </button>
              ))}
            </div>
            <small>
              La maison ajoute {C.tournament.houseBonusPerHuman} jetons par joueur inscrit, pour les {C.tournament.bonusTournamentsPerDay} premiers tournois du jour.
            </small>
          </div>

          <div className={g.field}>
            <span>Mode</span>
            <div className={g.modes} role="group" aria-label="Mode">
              {MODES.map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} disabled={m === "equipe" && !ownsCards} onClick={() => setMode(m)}>
                  <b>{TOURNAMENT.modes[m].name}</b>
                  <span>{m === "equipe" && !ownsCards ? "Il te faut au moins une carte à toi." : TOURNAMENT.modes[m].pitch}</span>
                </button>
              ))}
            </div>
          </div>

          {error && <Notice tone="erreur">{error}</Notice>}
          <Btn block type="submit" disabled={busy}>
            Ouvrir les inscriptions
          </Btn>
          <p className={g.small}>{TOURNAMENT.lobbyHint} Tout le groupe est prévenu à l'ouverture.</p>
        </form>
      )}
    </Screen>
  );
}

// ---------------------------------------------------------------------------
// Suivre un tournoi

function Live({ id }: { id: string }) {
  const room = useRoom();
  const { state } = room;
  const [view, setView] = useState<TournamentView | null>(() => state.tournaments.find((t) => t.id === id) ?? null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [seen, markSeen] = useSeen();
  const [replay, setReplay] = useState<{ fightId: string; auto: boolean } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [choice, setChoice] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const now = useNow(500);

  // Rythme des visites au serveur : calé sur la prochaine révélation pendant le direct.
  const delay = useRef(3000);
  const finished = useRef(false);
  if (view) {
    const nextReveal = view.matches.find((m) => m.revealAt > now)?.revealAt;
    delay.current = view.status === "attente" ? 5000 : view.status === "direct" && nextReveal ? Math.max(400, Math.min(3000, nextReveal - now + 350)) : 3000;
    finished.current = view.status === "annule" || (view.status === "fini" && !!view.prizes);
  }

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (stop) return;
      if (document.visibilityState === "visible" && !finished.current) {
        try {
          const next = await call<TournamentView>(room.gid, `tournaments/${id}`);
          if (!stop) {
            setView(next);
            setError("");
          }
        } catch (e) {
          if (!stop) setError((e as Error).message);
        }
      }
      if (!stop) timer = setTimeout(tick, delay.current);
    };
    timer = setTimeout(tick, 0);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [room.gid, id]);

  const fightOf = useMemo(() => new Map((view?.fights ?? []).map((f) => [f.id, f])), [view]);
  const myIndex = view ? view.entrants.findIndex((e) => e.uid === state.me.id) : -1;

  /** Le résultat d'un match devient visible : ticket, élimination, sacre. */
  const conclude = useCallback(
    (m: MatchView, loud: boolean) => {
      if (!view) return;
      markSeen(m.fightId);
      const bet = fightOf.get(m.fightId)?.myBet;
      const final = m.id === view.matches[view.matches.length - 1]?.id;
      if (bet || final) void room.refresh();
      if (m.winner === null || myIndex < 0 || (m.a !== myIndex && m.b !== myIndex)) return;
      const won = (m.winner === 0 ? m.a : m.b) === myIndex;
      if (!loud) return;
      if (won) fx.win();
      else fx.bad();
      setNote(won ? (final ? null : "Tu passes au tour suivant.") : `Tu es sorti du tournoi.${room.apero ? ` ${APERO.tournamentOut}` : ""}`);
    },
    [view, fightOf, myIndex, markSeen, room],
  );

  // Retransmission : chaque match révélé est rejoué à son tour ; les trop vieux sont passés.
  useEffect(() => {
    if (!view || replay) return;
    const next = view.matches.find((m) => m.winner !== null && !seen.has(m.fightId));
    if (!next) return;
    if (serverNow() - next.revealAt > LATE_MS || !fightOf.get(next.fightId)?.seed) conclude(next, false);
    else setReplay({ fightId: next.fightId, auto: true });
  }, [view, seen, replay, fightOf, conclude]);

  async function act(path: string, body: Record<string, unknown> = {}, money = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      setView(await call<TournamentView>(room.gid, `tournaments/${path}`, { id, ...body }));
      setChoice(null);
      if (money) void room.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!view)
    return (
      <Screen title={GAMES.tournoi.name} kicker="Tout le groupe">
        {error ? (
          <Notice tone="erreur">
            <p>{error}</p>
            <div className={g.row}>
              <Btn onClick={() => room.go("/tournoi")}>Ouvrir un tournoi</Btn>
            </div>
          </Notice>
        ) : (
          <p className={g.small}>On cherche le tournoi…</p>
        )}
      </Screen>
    );

  const rounds = TOURNAMENT.rounds[view.size] ?? [];
  const humans = view.entrants.filter((e) => !e.bot).length;
  const isHost = view.hostId === state.me.id;
  const modeInfo = TOURNAMENT.modes[view.mode];
  const head = (
    <header className={g.tHead}>
      <h2>{view.name}</h2>
      <div className={g.tTags}>
        <Tag>{modeInfo.name}</Tag>
        <Tag>{view.size} équipes</Tag>
        <Tag tone="flash">{view.fee ? `Entrée ${view.fee}` : "Entrée libre"}</Tag>
      </div>
    </header>
  );

  // --- Annulé ----------------------------------------------------------------
  if (view.status === "annule")
    return (
      <Screen title={GAMES.tournoi.name} kicker="Annulé">
        {head}
        <Notice>
          <p>{TOURNAMENT.cancelled}</p>
          <div className={g.row}>
            <Btn onClick={() => room.go("/tournoi")}>Ouvrir un autre tournoi</Btn>
          </div>
        </Notice>
      </Screen>
    );

  // --- Salle d'attente -------------------------------------------------------
  if (view.status === "attente") {
    const closesIn = view.createdAt + C.tournament.lobbyTtlMs - now;
    return (
      <Screen title={GAMES.tournoi.name} kicker="Inscriptions ouvertes">
        {head}
        <p className={g.small}>{modeInfo.pitch}</p>
        <ol className={g.seats}>
          {Array.from({ length: view.size }, (_, i) => {
            const e = view.entrants[i];
            return (
              <li key={e?.id ?? i} data-empty={e ? undefined : ""} data-me={e?.uid === state.me.id ? "" : undefined}>
                <i>{String(i + 1).padStart(2, "0")}</i>
                <span>{e ? e.name : "Place libre"}</span>
                {e?.uid === view.hostId && <Tag tone="dim">Organise</Tag>}
                {!e && <Tag tone="dim">La maison</Tag>}
              </li>
            );
          })}
        </ol>
        <div className={g.tPot}>
          <small>Cagnotte</small>
          <b>{view.pot}</b>
          <span>
            {plural(humans, "inscrit")} · la maison ajoute {C.tournament.houseBonusPerHuman} jetons par joueur
          </span>
        </div>
        <p className={g.small}>
          {TOURNAMENT.lobbyHint} {closesIn > 0 ? `La salle d'attente ferme dans ${duration(closesIn)}.` : ""}
        </p>
        {error && <Notice tone="erreur">{error}</Notice>}
        <div className={g.stack}>
          {!view.joined && (
            <Btn block disabled={busy || view.entrants.length >= view.size || state.me.coins < view.fee} onClick={() => void act("join", {}, true)}>
              {view.entrants.length >= view.size ? "Tournoi complet" : view.fee ? `M'inscrire pour ${view.fee} jetons` : "M'inscrire"}
            </Btn>
          )}
          {isHost && (
            <Btn block disabled={busy} onClick={() => void act("start")}>
              Coup d'envoi
            </Btn>
          )}
          {view.joined && !isHost && <p className={g.small}>Tu es inscrit. {view.hostName} donne le coup d'envoi.</p>}
          {view.joined && (
            <button type="button" className={g.textBtn} disabled={busy} onClick={() => void act(isHost && humans === 1 ? "cancel" : "leave", {}, true)}>
              {isHost && humans === 1 ? "Annuler le tournoi" : view.fee ? "Me désinscrire et reprendre ma mise" : "Me désinscrire"}
            </button>
          )}
          {isHost && humans > 1 && (
            <button type="button" className={g.textBtn} disabled={busy} onClick={() => void act("cancel", {}, true)}>
              Annuler le tournoi et rembourser tout le monde
            </button>
          )}
        </div>
      </Screen>
    );
  }

  // --- Draft -----------------------------------------------------------------
  if (view.status === "draft") {
    const draft = view.myDraft;
    const offer = draft?.offer ?? [];
    const chosen = choice ? room.byId.get(choice) : null;
    return (
      <Screen title={GAMES.tournoi.name} kicker={draft?.offer ? `Choix ${draft.round + 1} sur ${draft.rounds}` : "Draft en cours"}>
        {view.draftEndsAt && <TimerBar deadline={view.draftEndsAt} total={C.tournament.draft.seconds * 1000} />}
        {head}
        {draft ? (
          <>
            <div className={g.bench} aria-label="Ton équipe">
              {Array.from({ length: draft.rounds }, (_, i) => {
                const card = draft.picks[i];
                return card ? <Thumb key={card.id} card={card} size={46} /> : <span key={i} className={g.benchEmpty} />;
              })}
            </div>
            {draft.offer ? (
              <>
                <div className={g.offer} data-n={offer.length}>
                  {offer.map((cardId) => (
                    <OfferRow
                      key={cardId}
                      id={cardId}
                      selected={choice === cardId}
                      onClick={() => {
                        fx.tap();
                        setChoice(choice === cardId ? null : cardId);
                      }}
                    />
                  ))}
                </div>
                {error && <Notice tone="erreur">{error}</Notice>}
                <div className={g.sticky}>
                  <Btn block disabled={!choice || busy} onClick={() => choice && void act("pick", { cardId: choice })}>
                    {chosen ? `Prendre ${chosen.nickname}` : "Choisis une carte"}
                  </Btn>
                </div>
                <p className={g.small}>Temps écoulé : la maison choisit à ta place la carte la plus forte.</p>
              </>
            ) : (
              <Notice>Ton équipe est prête. Le tournoi démarre dès que tout le monde a choisi{view.draftEndsAt ? `, au plus tard dans ${duration(view.draftEndsAt - now)}` : ""}.</Notice>
            )}
          </>
        ) : (
          <Notice>Les joueurs choisissent leurs cartes. Le direct commence juste après, et tu pourras parier sur chaque match.</Notice>
        )}
        <Heading>Qui a fini</Heading>
        <ol className={g.seats}>
          {view.entrants.map((e, i) => (
            <li key={e.id} data-me={e.uid === state.me.id ? "" : undefined}>
              <i>{String(i + 1).padStart(2, "0")}</i>
              <span>{e.name}</span>
              <Tag tone={e.ready ? "flash" : "dim"}>{e.bot ? "La maison" : e.ready ? "Prêt" : "Choisit"}</Tag>
            </li>
          ))}
        </ol>
      </Screen>
    );
  }

  // --- Direct et podium --------------------------------------------------------
  const shown = (m: MatchView) => m.winner !== null && seen.has(m.fightId);
  const roundDone = (r: number) => view.matches.filter((m) => m.round === r).every(shown);
  /** Les affiches d'un tour ne sortent qu'une fois le tour d'avant regardé : sinon elles en donnent les vainqueurs. */
  const announced = (m: MatchView) => m.a !== null && m.b !== null && (m.round === 0 || roundDone(m.round - 1));
  const upcoming = view.matches.filter((m) => m.winner === null && announced(m));
  const allShown = view.matches.every(shown);
  const over = view.status === "fini" && allShown;
  const expanded = upcoming.find((m) => m.fightId === openId) ?? upcoming[0];
  const playing = replay ? fightOf.get(replay.fightId) : null;
  const nameOf = (i: number | null) => (i === null ? "À venir" : (view.entrants[i]?.name ?? "?"));
  const champion = view.prizes?.find((p) => p.rank === 1);
  const mine = myIndex >= 0 ? view.entrants[myIndex] : null;

  return (
    <Screen title={GAMES.tournoi.name} kicker={over ? "Terminé" : "En direct"}>
      {head}
      <div className={g.tPot}>
        <small>Cagnotte</small>
        <b>{view.pot}</b>
        <span>
          {over ? "partagée" : upcoming[0] ? `Prochain match dans ${duration(upcoming[0].revealAt - now)}` : "Retransmission en cours"} · partage {shareText(view.size)}
        </span>
      </div>

      {mine && mine.team.length > 0 && (
        <div className={g.myTeam}>
          <small>Ton équipe</small>
          <span>
            {mine.team.map((c) => (
              <Thumb key={c.id} card={c} size={38} />
            ))}
          </span>
        </div>
      )}

      {note && (
        <p className={g.banner} role="status">
          {note}
        </p>
      )}
      {error && <Notice tone="erreur">{error}</Notice>}

      {over && view.prizes && (
        <section className={g.podium}>
          <Tag tone="flash">Podium</Tag>
          <Voice big>
            {champion?.uid === state.me.id
              ? fill(TOURNAMENT.youWon, { name: view.name, n: champion.coins })
              : fill(TOURNAMENT.champion[view.id.length % TOURNAMENT.champion.length], { winner: champion?.name ?? "?", name: view.name })}
          </Voice>
          <ol>
            {view.prizes.map((p) => (
              <li key={`${p.rank}-${p.name}`} data-me={p.uid === state.me.id ? "" : undefined} data-first={p.rank === 1 ? "" : undefined}>
                <i>{p.rank === 1 ? "1er" : p.rank === 2 ? "2e" : "3e"}</i>
                <span>{p.name}</span>
                <b>{p.uid ? `+${p.coins}` : "la maison"}</b>
              </li>
            ))}
          </ol>
          {room.apero && champion?.uid === state.me.id && <p className={g.aperoNote}>Tu distribues 3 gorgées.</p>}
          <div className={g.row}>
            <Btn onClick={() => room.go("/tournoi")}>Ouvrir un autre tournoi</Btn>
            <Btn kind="ghost" onClick={() => room.go("/")}>
              Retour à la salle
            </Btn>
          </div>
        </section>
      )}

      {upcoming.length > 0 && (
        <>
          <Heading right={<Tag tone="red">Paris ouverts</Tag>}>À l'affiche</Heading>
          <div className={g.posters}>
            {upcoming.map((m) => {
              const fight = fightOf.get(m.fightId);
              if (!fight) return null;
              if (m === expanded) return <FightPoster key={m.id} fight={fight} seen={false} onSeen={() => {}} onUpdate={(f) => setView((cur) => (cur ? { ...cur, fights: cur.fights.map((x) => (x.id === f.id ? f : x)) } : cur))} managed />;
              return (
                <button key={m.id} type="button" className={g.matchRow} onClick={() => setOpenId(m.fightId)}>
                  <span>
                    <b>{fight.title}</b>
                    <small>
                      ×{fight.odds[0].toFixed(2)} contre ×{fight.odds[1].toFixed(2)} · dans {duration(m.revealAt - now)}
                    </small>
                  </span>
                  <Tag tone={fight.myBet ? "flash" : "dim"}>{fight.myBet ? `Ticket ${fight.myBet.stake}` : "Parier"}</Tag>
                </button>
              );
            })}
          </div>
        </>
      )}

      <Heading>Tableau</Heading>
      <div className={g.bracket}>
        {rounds.map((label, r) => (
          <section key={label}>
            <h3>{label}</h3>
            <ul>
              {view.matches
                .filter((m) => m.round === r)
                .map((m) => {
                  const known = announced(m);
                  const done = shown(m);
                  const bet = fightOf.get(m.fightId)?.myBet;
                  const side = (i: 0 | 1) => (
                    <span data-won={done && m.winner === i ? "" : undefined} data-lost={done && m.winner !== i ? "" : undefined} data-me={known && (i === 0 ? m.a : m.b) === myIndex ? "" : undefined}>
                      {known ? nameOf(i === 0 ? m.a : m.b) : "À venir"}
                    </span>
                  );
                  return (
                    <li key={m.id} data-live={!done && known ? "" : undefined}>
                      <div>
                        {side(0)}
                        <i>contre</i>
                        {side(1)}
                      </div>
                      <small>
                        {done ? (
                          <>
                            {bet ? (bet.side === m.winner ? `Ticket gagnant : +${bet.paid ?? bet.gain}` : `Ticket perdant : ${bet.stake}`) : "Joué"}
                            {fightOf.get(m.fightId)?.seed !== undefined && (
                              <button type="button" className={g.textBtn} onClick={() => setReplay({ fightId: m.fightId, auto: false })}>
                                Revoir
                              </button>
                            )}
                          </>
                        ) : !known ? (
                          "Après le tour précédent"
                        ) : m.winner !== null ? (
                          "Sur le ring"
                        ) : (
                          `Dans ${duration(m.revealAt - now)}`
                        )}
                      </small>
                    </li>
                  );
                })}
            </ul>
          </section>
        ))}
      </div>

      {replay && playing && playing.seed !== undefined && (
        <Replay
          key={replay.fightId}
          sides={playing.sides}
          seed={playing.seed}
          winner={playing.winner}
          title={playing.hook}
          budgetMs={replay.auto ? REPLAY_MS : undefined}
          autoCloseMs={replay.auto ? 4000 : undefined}
          onClose={() => {
            const m = view.matches.find((x) => x.fightId === replay.fightId);
            const auto = replay.auto;
            setReplay(null);
            if (m && auto) conclude(m, true);
          }}
        />
      )}
    </Screen>
  );
}
