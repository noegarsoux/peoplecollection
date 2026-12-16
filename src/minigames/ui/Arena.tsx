"use client";
/** L'Arène : un draft de cinq cartes parmi celles de tout le groupe, puis des combats jusqu'à cinq victoires ou deux défaites. */
import { useState } from "react";
import { beats } from "@/lib/game";
import { MINIGAMES as C } from "../config";
import { APERO, ARENA, GAMES, fill, plural } from "../copy";
import type { ArenaView, FighterCard, Side } from "../types";
import { call } from "./api";
import { fx } from "./fx";
import Replay from "./Replay";
import { Btn, FighterRow, Heading, Notice, OfferRow, OutcomePanel, Screen, Tag, Thumb, Voice, useRoom } from "./room";
import g from "./games.module.css";

/** Ce que le type d'une carte donne face à l'équipe d'en face : il frappe fort, ou il prend cher. */
function matchup(card: FighterCard, opponent: Side): string | undefined {
  const strong = opponent.cards.some((o) => beats(card.type) === o.type);
  const weak = opponent.cards.some((o) => beats(o.type) === card.type);
  if (strong && weak) return "avantage et menace";
  if (strong) return "avantage de type";
  if (weak) return "menacé";
  return undefined;
}

function Pips({ n, of, tone }: { n: number; of: number; tone: "win" | "loss" }) {
  return (
    <span className={g.pips} data-tone={tone} role="img" aria-label={`${n} sur ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} data-on={i < n ? "" : undefined} />
      ))}
    </span>
  );
}

export default function Arena() {
  const room = useRoom();
  const { state } = room;
  const [view, setView] = useState<ArenaView | null>(state.arena);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<string | null>(null);
  const [lineup, setLineup] = useState<string[]>([]);
  /** Combat joué par le serveur, en attente de sa retransmission. */
  const [pending, setPending] = useState<ArenaView | null>(null);
  const [banner, setBanner] = useState<{ won: boolean; text: string } | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function act(path: string, body: Record<string, unknown>, then?: (next: ArenaView) => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = await call<ArenaView>(room.gid, path, body);
      if (then) then(next);
      else setView(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const start = () =>
    act("arena/start", {}, (next) => {
      setView(next);
      setBanner(null);
      setChoice(null);
      setLineup([]);
      void room.refresh();
    });

  const take = () =>
    choice &&
    act("arena/pick", { cardId: choice }, (next) => {
      fx.good();
      setChoice(null);
      setView(next);
    });

  const send = () => lineup.length === C.arena.lineup && act("arena/fight", { lineup }, (next) => setPending(next));

  function afterFight() {
    const next = pending;
    setPending(null);
    if (!next?.lastFight) return;
    const won = next.lastFight.won;
    if (won) fx.win();
    else fx.bad();
    const lines = won ? ARENA.win : ARENA.loss;
    setBanner({ won, text: lines[next.lastFight.seed % lines.length] });
    setLineup([]);
    setView(next);
    if (next.status === "fini") void room.refresh();
  }

  const abandon = () =>
    act("arena/abandon", {}, (next) => {
      setLeaving(false);
      setBanner(null);
      setView(next);
      void room.refresh();
    });

  // --- Entrée ---------------------------------------------------------------
  if (!view) {
    const full = state.day.arenaRuns >= state.day.arenaMax;
    return (
      <Screen title={GAMES.arena.name} kicker="Jeu solo">
        <section className={g.intro}>
          <Voice big>{GAMES.arena.pitch}</Voice>
          <ol className={g.rules}>
            <li>
              {C.arena.picks} choix : à chaque fois, une carte parmi {C.arena.offersPerPick}, tirées dans tout le groupe.
            </li>
            <li>Avant chaque combat, tu alignes {C.arena.lineup} titulaires. Chaque type bat le suivant dans la roue.</li>
            <li>
              En face : une équipe sauvage, ou le fantôme d'une équipe draftée par quelqu'un du groupe.
            </li>
            <li>
              {plural(C.arena.maxLosses, "défaite")} et c'est fini. {plural(C.arena.maxWins, "victoire")} et tu sors par la grande porte.
            </li>
          </ol>
          <div className={g.ladder} aria-label="Récompenses selon le nombre de victoires">
            {C.arena.rewards.map((coins, wins) => (
              <div key={wins} data-top={wins === C.arena.maxWins ? "" : undefined}>
                <small>{wins} V</small>
                <b>{coins}</b>
              </div>
            ))}
          </div>
          {error && <Notice tone="erreur">{error}</Notice>}
          {!state.pool.arena ? (
            <Notice>Il faut au moins {C.arena.minCards} cartes dans le groupe pour ouvrir l'Arène.</Notice>
          ) : full ? (
            <Notice>{ARENA.full}</Notice>
          ) : (
            <>
              <Tag tone={state.day.arenaFree ? "flash" : "dim"}>{state.day.arenaFree ? ARENA.free : fill(ARENA.paid, { n: C.arena.fee })}</Tag>
              <Btn block disabled={busy || (!state.day.arenaFree && state.me.coins < C.arena.fee)} onClick={() => void start()}>
                Entrer dans l'Arène
              </Btn>
            </>
          )}
        </section>
      </Screen>
    );
  }

  // --- Fin du passage --------------------------------------------------------
  if (view.status === "fini" && !pending) {
    return (
      <Screen title={GAMES.arena.name} kicker="Bilan">
        {banner && (
          <p className={g.banner} data-won={banner.won ? "" : undefined}>
            {banner.text}
          </p>
        )}
        {view.outcome && (
          <OutcomePanel
            outcome={view.outcome}
            title={plural(view.wins, "victoire")}
            lines={[
              ["Victoires", `${view.wins} sur ${view.maxWins}`],
              ["Défaites", view.losses],
            ]}
            apero={banner && !banner.won ? APERO.arenaLoss : null}
          >
            <Btn
              onClick={() => {
                setView(null);
                setBanner(null);
              }}
            >
              Repasser à l'Arène
            </Btn>
            <Btn kind="ghost" onClick={() => room.go("/")}>
              Retour à la salle
            </Btn>
          </OutcomePanel>
        )}
      </Screen>
    );
  }

  const team = (
    <div className={g.bench} aria-label="Ton équipe">
      {Array.from({ length: view.rounds }, (_, i) => {
        const card = view.picks[i];
        return card ? <Thumb key={card.id} card={card} size={46} /> : <span key={i} className={g.benchEmpty} />;
      })}
    </div>
  );

  // --- Draft -----------------------------------------------------------------
  if (view.status === "draft") {
    const offer = view.offer ?? [];
    const chosen = choice ? room.byId.get(choice) : null;
    return (
      <Screen title={GAMES.arena.name} kicker={fill(ARENA.draftTitle, { n: view.round + 1, total: view.rounds })}>
        <p className={g.small}>{ARENA.draftHint}</p>
        {team}
        <div className={g.offer} data-n={offer.length}>
          {offer.map((id) => (
            <OfferRow
              key={id}
              id={id}
              selected={choice === id}
              onClick={() => {
                fx.tap();
                setChoice(choice === id ? null : id);
              }}
            />
          ))}
        </div>
        {error && <Notice tone="erreur">{error}</Notice>}
        <div className={g.sticky}>
          <Btn block disabled={!choice || busy} onClick={() => void take()}>
            {chosen ? `Prendre ${chosen.nickname}` : "Choisis une carte"}
          </Btn>
        </div>
        <button type="button" className={g.textBtn} onClick={() => setLeaving(true)}>
          Quitter l'Arène
        </button>
        {leaving && <Leave busy={busy} onYes={() => void abandon()} onNo={() => setLeaving(false)} wins={view.wins} />}
      </Screen>
    );
  }

  // --- Combats ---------------------------------------------------------------
  const opponent = view.opponent;
  const last = pending?.lastFight;
  const toggle = (id: string) => {
    fx.tap();
    setLineup((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= C.arena.lineup ? cur : [...cur, id]));
  };
  return (
    <Screen title={GAMES.arena.name} kicker={`Combat ${view.wins + view.losses + 1}`}>
      <div className={g.arenaScore}>
        <div>
          <small>Victoires</small>
          <Pips n={view.wins} of={view.maxWins} tone="win" />
        </div>
        <div>
          <small>Défaites</small>
          <Pips n={view.losses} of={view.maxLosses} tone="loss" />
        </div>
        <div>
          <small>En jeu</small>
          <b>{view.rewards[Math.min(view.wins + 1, view.rewards.length - 1)]}</b>
        </div>
      </div>

      {banner && (
        <p className={g.banner} data-won={banner.won ? "" : undefined}>
          {banner.text}
          {room.apero && !banner.won ? ` ${APERO.arenaLoss}` : ""}
        </p>
      )}

      {opponent && (
        <>
          <Heading right={view.ghostOf ? <Tag tone="red">Fantôme</Tag> : <Tag tone="dim">Sauvage</Tag>}>{opponent.label}</Heading>
          {view.ghostOf && <p className={g.small}>{fill(ARENA.ghostHint, { name: opponent.label.replace(/^Fantôme de /, "") })}</p>}
          <div className={g.rows}>
            {opponent.cards.map((c) => (
              <FighterRow key={c.id} card={c} />
            ))}
          </div>
        </>
      )}

      <Heading right={<Tag tone={lineup.length === C.arena.lineup ? "flash" : "dim"}>{lineup.length} sur {C.arena.lineup}</Tag>}>Tes titulaires</Heading>
      <p className={g.small}>{ARENA.lineupHint}</p>
      <div className={g.rows}>
        {view.picks.map((c) => (
          <FighterRow key={c.id} card={c} note={opponent ? matchup(c, opponent) : undefined} pressed={lineup.includes(c.id)} onClick={() => toggle(c.id)} />
        ))}
      </div>
      {error && <Notice tone="erreur">{error}</Notice>}
      <div className={g.sticky}>
        <Btn block disabled={lineup.length !== C.arena.lineup || busy} onClick={() => void send()}>
          {lineup.length === C.arena.lineup ? "Envoyer au combat" : `Encore ${plural(C.arena.lineup - lineup.length, "titulaire")} à choisir`}
        </Btn>
      </div>
      <button type="button" className={g.textBtn} onClick={() => setLeaving(true)}>
        Quitter l'Arène avec {view.rewards[Math.min(view.wins, view.rewards.length - 1)]} jetons
      </button>
      {leaving && <Leave busy={busy} onYes={() => void abandon()} onNo={() => setLeaving(false)} wins={view.wins} />}

      {pending && last && (
        <Replay
          sides={[{ label: "Ton équipe", cards: last.lineup.map((id) => pending.picks.find((p) => p.id === id)).filter(Boolean) as FighterCard[] }, last.opponent]}
          seed={last.seed}
          winner={last.won ? 0 : 1}
          title={`Combat ${pending.wins + pending.losses}`}
          onClose={afterFight}
        />
      )}
    </Screen>
  );
}

function Leave({ busy, onYes, onNo, wins }: { busy: boolean; onYes: () => void; onNo: () => void; wins: number }) {
  return (
    <div className={g.confirm} role="dialog" aria-modal="true" aria-label="Quitter l'Arène">
      <div>
        <h2>Quitter l'Arène ?</h2>
        <p>
          Ton passage s'arrête là. Tu repars avec la récompense de {plural(wins, "victoire")} : {C.arena.rewards[Math.min(wins, C.arena.rewards.length - 1)]} jetons.
        </p>
        <div className={g.row}>
          <Btn kind="danger" disabled={busy} onClick={onYes}>
            Quitter
          </Btn>
          <Btn kind="ghost" onClick={onNo}>
            Rester
          </Btn>
        </div>
      </div>
    </div>
  );
}
