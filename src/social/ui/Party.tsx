"use client";
/**
 * Briques partagées des écrans du mode soirée (téléphone et écran géant) :
 * état live rafraîchi en continu, horloge calée sur le serveur, petits composants.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/components/ui";
import { rarityOf } from "@/lib/game";
import type { LeaderboardEntry, PartyAward, PartyState } from "@/src/social/types";

export type PartyDrop = PartyState["drops"][number];
export type ApiError = Error & { status?: number; code?: string };

export const POLL_MS = 4000;

/**
 * État live d'une soirée. Rafraîchi toutes les `intervalMs`, en pause quand
 * l'onglet est caché, et sans jamais empiler deux requêtes.
 */
export function usePartyState(id: string, intervalMs = POLL_MS) {
  const [state, setState] = useState<PartyState | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  /** Décalage entre l'horloge du serveur et celle de l'appareil. */
  const [skew, setSkew] = useState(0);
  const busy = useRef(false);
  const stopped = useRef(false);

  const refresh = useCallback(async () => {
    if (!id || busy.current) return;
    busy.current = true;
    try {
      const s = await api<PartyState>(`social/parties/${encodeURIComponent(id)}`);
      setState(s);
      setSkew(s.now - Date.now());
      setError(null);
      stopped.current = false;
    } catch (e) {
      const err = e as ApiError;
      setError(err);
      // Inutile d'insister : il faut se connecter, rejoindre le groupe, ou la soirée n'existe pas.
      if (err.status === 401 || err.status === 403 || err.status === 404) stopped.current = true;
    } finally {
      busy.current = false;
    }
  }, [id]);

  const ended = state?.party.status === "ended" && !!state.party.awards;
  useEffect(() => {
    stopped.current = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      // Une fois les trophées remis, plus rien ne bouge : on ralentit.
      timer = setInterval(() => !stopped.current && refresh(), ended ? intervalMs * 8 : intervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        if (!stopped.current) refresh();
        start();
      }
    };
    if (!document.hidden) {
      refresh();
      start();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh, intervalMs, ended]);

  return { state, error, skew, refresh };
}

/** Heure du serveur, mise à jour chaque seconde (pour les comptes à rebours). */
export function useNow(skew: number) {
  const [now, setNow] = useState(() => Date.now() + skew);
  useEffect(() => {
    setNow(Date.now() + skew);
    const t = setInterval(() => setNow(Date.now() + skew), 1000);
    return () => clearInterval(t);
  }, [skew]);
  return now;
}

const two = (n: number) => String(n).padStart(2, "0");

/** « 1:04:09 », « 12:30 » ou « 3 j 4 h » pour les soirées prévues longtemps à l'avance. */
export function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} j ${h} h`;
  if (h > 0) return `${h}:${two(m)}:${two(s % 60)}`;
  return `${two(m)}:${two(s % 60)}`;
}

/** Version lue par les lecteurs d'écran. */
export function spokenCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min`;
  return `${s} s`;
}

export const formatClock = (ts: number) => new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const formatDay = (ts: number) => new Date(ts).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export type Phase = { label: string; countdownLabel: string; remaining: number };

export function phaseOf(party: PartyState["party"], now: number): Phase {
  if (party.status === "scheduled") return { label: "Bientôt", countdownLabel: "Début dans", remaining: party.startsAt - now };
  if (party.status === "live") return { label: "En cours", countdownLabel: "Fin dans", remaining: party.endsAt - now };
  return { label: "Terminée", countdownLabel: "", remaining: 0 };
}

/** Message d'erreur plein écran, avec le bon lien selon le cas. */
export function PartyProblem({ error, dark }: { error: ApiError; dark?: boolean }) {
  const status = error.status;
  return (
    <div className={`pty-problem${dark ? " pty-problem-dark" : ""}`} role="alert">
      <h1>{status === 401 ? "Qui va là ?" : status === 404 ? "Soirée introuvable" : status === 403 ? "Soirée privée" : "Oups"}</h1>
      <p>
        {status === 401
          ? "Il faut être connecté·e pour entrer dans la soirée."
          : status === 403
            ? "Tu ne fais pas encore partie du groupe : demande le code de la soirée pour entrer."
            : error.message}
      </p>
      <div className="pty-problem-actions">
        {status === 401 && (
          <a className="btn" href="/">
            Me connecter
          </a>
        )}
        {status === 403 && (
          <a className="btn" href="/soiree">
            Entrer un code
          </a>
        )}
        {status !== 401 && (
          <a className="btn ghost" href="/">
            Retour au jeu
          </a>
        )}
      </div>
    </div>
  );
}

/** Carte d'édition limitée : numéro « n/N », finition or pour la première et la dernière. */
export function PartyDropCard({ drop, className = "" }: { drop: PartyDrop; className?: string }) {
  const { edition } = drop;
  return (
    <article
      className={`pty-drop${edition.gold ? " pty-gold" : ""}${drop.holo ? " pty-holo" : ""} ${className}`}
      data-r={drop.rarity}
      aria-label={`${drop.nickname}, ${drop.title}, édition ${edition.number} sur ${edition.total}${edition.gold ? ", finition or" : ""}`}
    >
      <div className="pty-drop-inner">
        <div className="pty-drop-photo" style={drop.photo ? { backgroundImage: `url("${drop.photo}")` } : undefined}>
          {!drop.photo && <span aria-hidden="true">{drop.nickname.slice(0, 1).toUpperCase()}</span>}
          <span className="pty-drop-num">
            {edition.number}/{edition.total}
          </span>
          {edition.gold && <span className="pty-drop-goldtag">Or</span>}
        </div>
        <div className="pty-drop-foot">
          <b>{drop.nickname}</b>
          <span className="pty-drop-title">{drop.title}</span>
          <span className="pty-drop-meta">
            {rarityOf(drop.rarity).label}
            {drop.holo ? " · Holo" : ""} · chez {drop.ownerName}
          </span>
        </div>
      </div>
    </article>
  );
}

/** Jauge de l'édition limitée. */
export function PartyEditionGauge({ minted, total }: { minted: number; total: number }) {
  const left = Math.max(0, total - minted);
  return (
    <div className="pty-gauge">
      <div className="pty-gauge-head">
        <span className="pty-gauge-count">
          <b>{minted}</b> / {total}
        </span>
        <span className="pty-gauge-left">{left === 0 ? "Édition épuisée !" : left === 1 ? "Plus qu'une : elle sera en or" : `${left} exemplaires à saisir`}</span>
      </div>
      <div className="pty-track pty-track-gold" role="progressbar" aria-label="Édition limitée" aria-valuemin={0} aria-valuemax={total} aria-valuenow={minted}>
        <i style={{ width: `${total ? Math.min(100, (minted / total) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

/** Podium des trois premiers du classement. */
export function PartyPodium({ entries }: { entries: LeaderboardEntry[] }) {
  const top = entries.filter((e) => e.score > 0).slice(0, 3);
  if (!top.length) return null;
  // Affichage classique : 2e à gauche, 1er au centre, 3e à droite.
  const order = [top[1], top[0], top[2]].filter(Boolean);
  return (
    <ol className="pty-podium" aria-label="Podium">
      {order.map((e) => {
        const place = top.indexOf(e) + 1;
        return (
          <li key={e.userId} className={`pty-podium-step pty-podium-${place}`}>
            <span className="pty-podium-name">{e.username}</span>
            <span className="pty-podium-score">{e.score} pts</span>
            <span className="pty-podium-block" aria-label={`Place ${place}`}>
              {place}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Remise des trophées de fin de soirée. */
export function PartyAwards({ awards }: { awards: PartyAward[] }) {
  if (!awards.length) return <p className="pty-empty">Personne n'a joué ce soir… la prochaine sera la bonne !</p>;
  return (
    <ul className="pty-awards">
      {awards.map((a, i) => (
        <li key={a.key} className={`pty-award${a.key === "mvp" ? " pty-award-mvp" : ""}`} style={{ animationDelay: `${i * 0.18}s` }}>
          <span className="pty-award-emoji" aria-hidden="true">
            {a.emoji}
          </span>
          <span className="pty-award-title">{a.title}</span>
          <b className="pty-award-name">{a.username}</b>
          <span className="pty-award-value">{a.key === "chanceux" ? `Carte ${a.unit}` : `${a.value} ${a.unit}`}</span>
        </li>
      ))}
    </ul>
  );
}
