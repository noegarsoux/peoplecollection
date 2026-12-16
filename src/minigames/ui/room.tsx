"use client";
/**
 * Ce que tous les écrans de L'Arrière-salle partagent : l'état de la salle, les cartes du groupe,
 * et quelques briques d'affichage (vignettes, chronos, bilan de fin de partie).
 */
import { createContext, useContext, useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { TYPE_INFO, cardPower, rarityOf } from "@/lib/game";
import { TCard } from "@/components/ui";
import type { ClientCard } from "@/components/ui";
import { APERO } from "../copy";
import type { FighterCard, GameOutcome, HubState, PublicCard, Side } from "../types";
import { serverNow } from "./api";
import s from "./room.module.css";

export type Room = {
  gid: string;
  state: HubState;
  cards: PublicCard[];
  byId: Map<string, PublicCard>;
  /** Recharge l'état de la salle (solde, compteurs, classements). */
  refresh: () => Promise<void>;
  setCoins: (coins: number) => void;
  go: (route: string) => void;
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
  const left = Math.max(0, Math.min(1, (deadline - now) / total));
  return (
    <div className={s.timer} role="timer" aria-label={`${Math.ceil((deadline - now) / 1000)} secondes`}>
      <i style={{ width: `${(paused ? 1 : left) * 100}%` }} data-low={!paused && left < 0.3 ? "" : undefined} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cartes

/** Carte complète du groupe, dessinée par le composant de la base. */
export function PoolCard({ id, onClick, selected }: { id: string; onClick?: () => void; selected?: boolean }) {
  const { byId } = useRoom();
  const card = byId.get(id);
  if (!card) return <div className={s.ghostCard}>Carte retirée</div>;
  return <TCard card={card as ClientCard} onClick={onClick} selected={selected} />;
}

/** Carte dont on cache le type, la rareté et les stats (questions de quiz). */
export function MysteryCard({ id, hideName }: { id: string; hideName?: boolean }) {
  const { byId } = useRoom();
  const card = byId.get(id);
  if (!card) return <div className={s.ghostCard}>Carte retirée</div>;
  return (
    <div className={s.mystery}>
      <div className={s.mysteryPhoto} style={card.photo ? { backgroundImage: `url("${card.photo}")` } : undefined} />
      <div className={s.mysteryFoot}>
        <b>{hideName ? "?????" : card.nickname}</b>
        <span>{hideName ? "Dossier classé" : card.title}</span>
      </div>
    </div>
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

/** Vignette d'un combattant : sa photo si la carte existe toujours, sinon ses initiales. */
export function Thumb({ card, size = 52, dim }: { card: Pick<FighterCard, "id" | "nickname" | "type" | "rarity"> & { sourceId?: string; bot?: boolean; holo?: boolean }; size?: number; dim?: boolean }) {
  const { byId } = useRoom();
  const photo = byId.get(card.sourceId ?? card.id)?.photo;
  const style: CSSProperties = { width: size, height: size, ["--type" as any]: TYPE_INFO[card.type]?.color ?? "#888" };
  if (photo) style.backgroundImage = `url("${photo}")`;
  return (
    <span className={s.thumb} data-r={card.rarity} data-dim={dim ? "" : undefined} data-bot={card.bot ? "" : undefined} style={style} title={card.nickname}>
      {!photo && <b style={{ fontSize: size * 0.36 }}>{initials(card.nickname)}</b>}
    </span>
  );
}

/** Un combattant en ligne : vignette, nom, type et puissance. */
export function FighterRow({ card, right }: { card: FighterCard; right?: ReactNode }) {
  return (
    <div className={s.fighter}>
      <Thumb card={card} size={44} />
      <div className={s.fighterText}>
        <b>{card.nickname}</b>
        <span>
          <i style={{ background: TYPE_INFO[card.type]?.color }} />
          {card.type} · {rarityOf(card.rarity).label}
          {card.holo ? " holo" : ""} · {cardPower(card)}
        </span>
      </div>
      {right}
    </div>
  );
}

export function SideBlock({ side, odds, tone, winner, children }: { side: Side; odds?: number; tone: "rouge" | "jaune"; winner?: boolean | null; children?: ReactNode }) {
  return (
    <div className={s.side} data-tone={tone} data-won={winner === true ? "" : undefined} data-lost={winner === false ? "" : undefined}>
      <div className={s.sideHead}>
        <b>{side.label}</b>
        {odds !== undefined && <span className={s.odds}>×{odds.toFixed(2)}</span>}
      </div>
      <div className={s.sideThumbs}>
        {side.cards.map((c) => (
          <Thumb key={c.id} card={c} size={side.cards.length > 2 ? 46 : 58} />
        ))}
      </div>
      <div className={s.sideMeta}>{side.cards.map((c) => c.type).join(" · ")}</div>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mise en page

export function Screen({ title, kicker, back = "/", children, right }: { title: string; kicker?: string; back?: string; children: ReactNode; right?: ReactNode }) {
  const { go, state } = useRoom();
  return (
    <>
      <header className={s.top}>
        <div className={s.topIn}>
          <button className={s.back} onClick={() => go(back)} aria-label="Retour">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <div className={s.topTitle}>
            {kicker && <span>{kicker}</span>}
            <b>{title}</b>
          </div>
          {right ?? <Coins n={state.me.coins} />}
        </div>
      </header>
      <main className={s.wrap}>{children}</main>
    </>
  );
}

export function Coins({ n, plus }: { n: number; plus?: boolean }) {
  return (
    <span className={s.coins} data-plus={plus ? "" : undefined}>
      <i aria-hidden="true" />
      {plus && n > 0 ? "+" : ""}
      {n}
      <span className={s.sr}> jetons</span>
    </span>
  );
}

/** Bilan de fin de partie : gains, plafond, record, case de fidélité, et la conséquence en mode apéro. */
export function OutcomePanel({ outcome, title, apero, children }: { outcome: GameOutcome; title: string; apero?: string | null; children?: ReactNode }) {
  const room = useRoom();
  const bonus = outcome.bonus.reduce((sum, b) => sum + (b.included ? 0 : b.coins), 0);
  return (
    <section className={s.outcome}>
      <h2>{title}</h2>
      {outcome.line && <p className={s.outcomeLine}>{outcome.line}</p>}
      <div className={s.outcomeCoins}>
        <Coins n={outcome.paid + bonus + outcome.loyaltyCoins} plus />
      </div>
      <ul className={s.outcomeList}>
        {outcome.record === "groupe" && <li data-kind="record">Record du groupe</li>}
        {outcome.record === "perso" && <li data-kind="record">Record personnel</li>}
        {outcome.bonus.map((b) => (
          <li key={b.label}>
            {b.label} : {b.included ? "dont " : "+"}
            {b.coins} jetons
          </li>
        ))}
        {outcome.capped && (
          <li data-kind="cap">
            Plafond du jour atteint ({room.state.day.arcadeCap} jetons pour les jeux solo). La partie rapportait {outcome.earned}, la maison en verse {outcome.paid}. Les records, eux, comptent toujours.
          </li>
        )}
        {outcome.stamp && !outcome.loyaltyCoins && <li>Une case de plus sur ta carte de fidélité</li>}
        {outcome.loyaltyCoins > 0 && <li data-kind="record">Carte de fidélité remplie : +{outcome.loyaltyCoins} jetons</li>}
      </ul>
      {room.apero && apero && <p className={s.apero}>{apero}</p>}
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
    <div className={s.loader}>
      <i />
      {label && <p>{label}</p>}
    </div>
  );
}

/** Fenêtre de confirmation du mode apéro (réservé aux adultes, toujours facultatif). */
export function AperoGate({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <div className={s.modalBg} onClick={onNo}>
      <div className={s.modal} role="dialog" aria-modal="true" aria-label={APERO.title} onClick={(e) => e.stopPropagation()}>
        <h2>{APERO.title}</h2>
        <p>{APERO.notice}</p>
        <div className={s.actions}>
          <button className="btn" onClick={onYes}>
            {APERO.confirm}
          </button>
          <button className="btn ghost" onClick={onNo}>
            Non merci
          </button>
        </div>
      </div>
    </div>
  );
}
