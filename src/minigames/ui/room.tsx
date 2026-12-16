"use client";
/**
 * Ce que tous les écrans de L'Arrière-salle partagent : l'état de la salle, les cartes du groupe,
 * et les briques d'affichage (boutons, portraits, chronos, reçu de fin de partie).
 */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";
import { TYPE_INFO, cardPower, rarityOf } from "@/lib/game";
import { TCard } from "@/components/ui";
import type { ClientCard } from "@/components/ui";
import { PersonCard } from "@/src/cards/PersonCard";
import { toCardView } from "@/src/cards/adapter";
import { Spark } from "@/src/cards/glyphs";
import { APERO, HUB } from "../copy";
import { CARD_STATS, STAT_LABEL, statValue } from "../engine/pool";
import type { BoardEntry, FighterCard, GameOutcome, HubState, PublicCard, Side } from "../types";
import { serverNow } from "./api";
import { fx } from "./fx";
import s from "./room.module.css";

export type Room = {
  gid: string;
  state: HubState;
  cards: PublicCard[];
  byId: Map<string, PublicCard>;
  /** Recharge l'état de la salle (solde, compteurs, classements). */
  refresh: () => Promise<void>;
  setCoins: (coins: number) => void;
  /** Corrige l'état local sans attendre le serveur (solde après une mise, par exemple). */
  patch: (fn: (state: HubState) => HubState) => void;
  go: (route: string) => void;
  /** Adresse de retour vers le reste du jeu. */
  home: string;
  apero: boolean;
  setApero: (on: boolean) => void;
  sound: boolean;
  setSound: (on: boolean) => void;
  say: (message: string) => void;
};

export const RoomContext = createContext<Room | null>(null);

export function useRoom(): Room {
  const room = useContext(RoomContext);
  if (!room) throw new Error("Hors de la salle.");
  return room;
}

// ---------------------------------------------------------------------------
// Temps

/** L'heure du serveur, rafraîchie à intervalle régulier pour animer les chronos. */
export function useNow(everyMs = 250): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

export function duration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

/** Barre de temps qui se vide jusqu'à `deadline`. */
export function TimerBar({ deadline, total, paused }: { deadline: number; total: number; paused?: boolean }) {
  const now = useNow(100);
  const left = paused ? 1 : Math.max(0, Math.min(1, (deadline - now) / total));
  return (
    <div className={s.timer} role="timer" aria-label={`${Math.max(0, Math.ceil((deadline - now) / 1000))} secondes`} data-low={!paused && left < 0.3 ? "" : undefined}>
      <i style={{ transform: `scaleX(${left})` }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Boutons et textes

type Look = { kind?: "primary" | "ghost" | "danger" | "paper" | "ink"; block?: boolean; small?: boolean };

/** Bouton de la salle. Le son du clic est coupé avec `quiet`. */
export function Btn({ kind = "primary", block, small, quiet, className, onClick, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & Look & { quiet?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`${s.btn}${className ? ` ${className}` : ""}`}
      data-kind={kind}
      data-block={block ? "" : undefined}
      data-small={small ? "" : undefined}
      onClick={(e) => {
        if (!quiet) fx.tap();
        onClick?.(e);
      }}
    />
  );
}

export function LinkBtn({ kind = "primary", block, small, className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & Look) {
  return <a {...rest} className={`${s.btn}${className ? ` ${className}` : ""}`} data-kind={kind} data-block={block ? "" : undefined} data-small={small ? "" : undefined} />;
}

/** La voix du bookmaker : une phrase en italique. */
export function Voice({ children, big }: { children: ReactNode; big?: boolean }) {
  return (
    <p className={s.voice} data-big={big ? "" : undefined}>
      {children}
    </p>
  );
}

/** Petite étiquette en capitales (rubrique, état, chiffre). */
export function Tag({ children, tone }: { children: ReactNode; tone?: "flash" | "red" | "dim" }) {
  return (
    <span className={s.tag} data-tone={tone}>
      {children}
    </span>
  );
}

/** Titre de rubrique, avec l'éclat du flash pour puce. */
export function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className={s.heading}>
      <h2>
        <Spark className={s.spark} />
        {children}
      </h2>
      {right}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cartes

/** Carte complète du groupe, dessinée par le composant du jeu. */
export function PoolCard({ id, onClick, selected }: { id: string; onClick?: () => void; selected?: boolean }) {
  const { byId } = useRoom();
  const card = byId.get(id);
  if (!card) return <div className={s.gone}>Carte retirée</div>;
  return <TCard card={card as ClientCard} onClick={onClick} selected={selected} />;
}

/**
 * Une carte proposée au draft : la carte en petit, et ses chiffres en clair à côté
 * (à cette taille, ils ne se lisent pas sur la carte).
 */
export function OfferRow({ id, selected, onClick }: { id: string; selected?: boolean; onClick: () => void }) {
  const { byId } = useRoom();
  const card = byId.get(id);
  const view = useMemo(() => (card ? toCardView(card as ClientCard) : null), [card]);
  if (!card || !view) return <div className={s.gone}>Carte retirée</div>;
  return (
    <button type="button" className={s.offerRow} aria-pressed={!!selected} onClick={onClick}>
      <span className={s.offerFace}>
        <PersonCard card={view} tilt="none" />
      </span>
      <span className={s.offerText}>
        <b>{card.nickname}</b>
        <span className={s.offerMeta}>
          <i style={{ background: TYPE_INFO[card.type]?.color }} />
          {card.type} · {rarityOf(card.rarity).label}
          {card.holo ? " · holo" : ""}
        </span>
        <span className={s.offerStats}>
          {CARD_STATS.map((stat) => (
            <span key={stat}>
              <i>{STAT_LABEL[stat]}</i>
              {statValue(card, stat)}
            </span>
          ))}
        </span>
        <span className={s.offerPower}>Puissance {cardPower(card)}</span>
        <em>{card.title}</em>
      </span>
    </button>
  );
}

/**
 * Portrait : la photo et le nom, sans le type, la rareté ni les stats. Sert quand une de ces
 * informations est justement la question. `value` affiche un chiffre sous le nom.
 */
export function Portrait({ id, hideName, label, value, state, stamp }: { id: string; hideName?: boolean; label?: string; value?: ReactNode; state?: "good" | "bad"; stamp?: string }) {
  const { byId } = useRoom();
  const card = byId.get(id);
  if (!card) return <div className={s.gone}>Carte retirée</div>;
  return (
    <figure className={s.portrait} data-state={state}>
      <div className={s.portraitPhoto}>
        {card.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={card.photo} alt="" draggable={false} />
        ) : (
          <Spark className={s.portraitEmpty} />
        )}
        <span className={s.corner} data-at="tl" />
        <span className={s.corner} data-at="tr" />
        <span className={s.corner} data-at="bl" />
        <span className={s.corner} data-at="br" />
        {stamp && <span className={s.portraitStamp}>{stamp}</span>}
      </div>
      <figcaption>
        <b>{hideName ? "?????" : card.nickname}</b>
        <span>{hideName ? "Dossier classé" : card.title}</span>
        {(label || value !== undefined) && (
          <div className={s.portraitValue}>
            {label && <small>{label}</small>}
            <strong>{value}</strong>
          </div>
        )}
      </figcaption>
    </figure>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

type ThumbCard = Pick<FighterCard, "id" | "nickname" | "type" | "rarity"> & { sourceId?: string; bot?: boolean };

/** Vignette d'un combattant : sa photo si la carte existe toujours, sinon ses initiales. */
export function Thumb({ card, size = 52, dim }: { card: ThumbCard; size?: number; dim?: boolean }) {
  const { byId } = useRoom();
  const photo = byId.get(card.sourceId ?? card.id)?.photo;
  const style: CSSProperties = { width: size, height: size, ["--type" as string]: TYPE_INFO[card.type]?.color ?? "#888" };
  if (photo) style.backgroundImage = `url("${photo}")`;
  return (
    <span className={s.thumb} data-dim={dim ? "" : undefined} data-bot={card.bot ? "" : undefined} style={style} title={card.nickname}>
      {!photo && <b style={{ fontSize: size * 0.4 }}>{initials(card.nickname)}</b>}
    </span>
  );
}

/** Un combattant en ligne : vignette, nom, type, rareté et puissance. */
export function FighterRow({ card, right, note, onClick, pressed }: { card: FighterCard; right?: ReactNode; note?: string; onClick?: () => void; pressed?: boolean }) {
  const body = (
    <>
      <Thumb card={card} size={44} />
      <span className={s.fighterText}>
        <b>{card.nickname}</b>
        <span>
          <i style={{ background: TYPE_INFO[card.type]?.color }} />
          {card.type} · {rarityOf(card.rarity).label}
          {card.holo ? " holo" : ""}
          {note ? ` · ${note}` : ""}
        </span>
      </span>
      {right ?? <span className={s.power}>{cardPower(card)}</span>}
    </>
  );
  if (!onClick) return <div className={s.fighter}>{body}</div>;
  return (
    <button type="button" className={s.fighter} aria-pressed={!!pressed} onClick={onClick}>
      {body}
    </button>
  );
}

/** Un coin du ring : le nom de l'équipe, ses combattants, sa cote. Cliquable quand on peut parier dessus. */
export function SideBlock({ side, odds, corner, result, onClick, pressed, children }: { side: Side; odds?: number; corner: 0 | 1; result?: "won" | "lost" | null; onClick?: () => void; pressed?: boolean; children?: ReactNode }) {
  const body = (
    <>
      <span className={s.sideThumbs}>
        {side.cards.map((c) => (
          <Thumb key={c.id} card={c} size={side.cards.length > 2 ? 40 : 52} dim={result === "lost"} />
        ))}
      </span>
      <b className={s.sideName}>{side.label}</b>
      <span className={s.sideMeta}>{[...new Set(side.cards.map((c) => c.type))].join(" · ")}</span>
      {odds !== undefined && <span className={s.odds}>×{odds.toFixed(2)}</span>}
      {children}
    </>
  );
  if (onClick)
    return (
      <button type="button" className={s.side} data-corner={corner} data-result={result ?? undefined} aria-pressed={!!pressed} onClick={onClick}>
        {body}
      </button>
    );
  return (
    <div className={s.side} data-corner={corner} data-result={result ?? undefined}>
      {body}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mise en page

const BackIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" aria-hidden="true">
    <path d="M15 5l-7 7 7 7" />
  </svg>
);

export function Screen({ title, kicker, back = "/", children, right }: { title: string; kicker?: string; back?: string; children: ReactNode; right?: ReactNode }) {
  const { go, state } = useRoom();
  return (
    <>
      <header className={s.top}>
        <div className={s.topIn}>
          <button type="button" className={s.back} onClick={() => go(back)} aria-label="Retour">
            <BackIcon />
          </button>
          <div className={s.topTitle}>
            <span>{kicker ?? HUB.name}</span>
            <b>{title}</b>
          </div>
          {right ?? <Coins n={state.me.coins} />}
        </div>
      </header>
      <main className={s.wrap}>{children}</main>
    </>
  );
}

export { BackIcon };

export function Coins({ n, plus }: { n: number; plus?: boolean }) {
  return (
    <span className={s.coins} data-plus={plus ? "" : undefined}>
      <i aria-hidden="true" />
      <b key={n}>
        {plus && n > 0 ? "+" : ""}
        {n}
      </b>
      <span className={s.sr}> jetons</span>
    </span>
  );
}

export function RankList({ entries, unit, limit = 10, empty }: { entries: BoardEntry[]; unit?: string; limit?: number; empty?: string }) {
  const { state } = useRoom();
  if (!entries.length) return empty ? <p className={s.dim}>{empty}</p> : null;
  return (
    <ol className={s.rank}>
      {entries.slice(0, limit).map((e, i) => (
        <li key={e.uid} data-me={e.uid === state.me.id ? "" : undefined} data-first={i === 0 ? "" : undefined}>
          <i>{String(i + 1).padStart(2, "0")}</i>
          <span>{e.username}</span>
          <b>
            {e.score}
            {unit ? <small> {unit}</small> : null}
          </b>
        </li>
      ))}
    </ol>
  );
}

/**
 * Fin de partie : un reçu de caisse. Gains, primes, plafond du jour, record, case de fidélité,
 * et la conséquence en mode apéro.
 */
export function OutcomePanel({ outcome, title, lines, apero, children }: { outcome: GameOutcome; title: string; lines?: [string, ReactNode][]; apero?: string | null; children?: ReactNode }) {
  const room = useRoom();
  const extra = outcome.bonus.reduce((sum, b) => sum + (b.included ? 0 : b.coins), 0);
  const total = outcome.paid + extra + outcome.loyaltyCoins;
  return (
    <section className={s.outcome}>
      <div className={s.receipt}>
        <header>
          <span>{HUB.name}</span>
          <span>Reçu</span>
        </header>
        <h2>{title}</h2>
        {outcome.line && <p className={s.receiptVoice}>{outcome.line}</p>}
        <dl>
          {lines?.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          <div>
            <dt>Gain de la partie</dt>
            <dd>{outcome.earned}</dd>
          </div>
          {outcome.capped && (
            <div>
              <dt>Plafond du jour</dt>
              <dd>versé {outcome.paid}</dd>
            </div>
          )}
          {outcome.bonus.map((b) => (
            <div key={b.label}>
              <dt>{b.included ? `Dont ${b.label.toLowerCase()}` : b.label}</dt>
              <dd>
                {b.included ? "" : "+"}
                {b.coins}
              </dd>
            </div>
          ))}
          {outcome.loyaltyCoins > 0 && (
            <div>
              <dt>Carte de fidélité remplie</dt>
              <dd>+{outcome.loyaltyCoins}</dd>
            </div>
          )}
          <div data-total="">
            <dt>Encaissé</dt>
            <dd>
              {total} {total > 1 ? "jetons" : "jeton"}
            </dd>
          </div>
        </dl>
        {outcome.record && <span className={s.stamped}>{outcome.record === "groupe" ? "Record du groupe" : "Record perso"}</span>}
        {outcome.capped && (
          <p className={s.fine}>
            Plafond des jeux solo atteint pour aujourd'hui ({room.state.day.arcadeCap} jetons). Les records, eux, comptent toujours.
          </p>
        )}
        {outcome.stamp && !outcome.loyaltyCoins && <p className={s.fine}>Une case de plus sur ta carte de fidélité.</p>}
      </div>
      {room.apero && apero && <p className={s.aperoLine}>{apero}</p>}
      {children && <div className={s.actions}>{children}</div>}
    </section>
  );
}

export function Notice({ children, tone }: { children: ReactNode; tone?: "erreur" | "info" }) {
  return (
    <div className={s.notice} data-tone={tone ?? "info"} role={tone === "erreur" ? "alert" : "status"}>
      {children}
    </div>
  );
}

export function Loader({ label }: { label?: string }) {
  return (
    <div className={s.loader} role="status">
      <Spark className={s.loaderSpark} />
      {label && <p>{label}</p>}
    </div>
  );
}

/** Fenêtre de confirmation du mode apéro (réservé aux adultes, toujours facultatif). */
export function AperoGate({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className={s.modalBg} onClick={onNo}>
      <div className={s.modal} role="dialog" aria-modal="true" aria-label={APERO.title} onClick={(e) => e.stopPropagation()}>
        <Tag tone="flash">Réservé aux adultes</Tag>
        <h2>{APERO.title}</h2>
        <p>{APERO.notice}</p>
        <div className={s.actions}>
          <Btn onClick={onYes}>{APERO.confirm}</Btn>
          <Btn kind="ghost" onClick={onNo}>
            Non merci
          </Btn>
        </div>
      </div>
    </div>
  );
}

export { Spark };
