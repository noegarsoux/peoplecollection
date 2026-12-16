"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/components/ui";
import { rarityOf } from "@/lib/game";
import type { Leaderboard, LeaderboardEntry, LeaderboardMetric, LeaderboardPeriod } from "@/src/social/types";
import { SocEmpty, SocError, SocLoading, useHub } from "./SocShared";

type MetricsMeta = Record<LeaderboardMetric, { title: string; unit: string; periods: LeaderboardPeriod[] }>;

const METRIC_EMOJI: Record<LeaderboardMetric, string> = {
  collection: "🗂️",
  size: "📚",
  rare: "💎",
  captures: "📸",
  trades: "🤝",
  elo: "⚔️",
  star: "🌟",
  party: "🪩",
};

const METRIC_BLURB: Record<LeaderboardMetric, string> = {
  collection: "La valeur totale de ta collection (rareté, niveau, holo).",
  size: "Le nombre de cartes possédées.",
  rare: `Le nombre de cartes ${rarityOf("epique").label}, ${rarityOf("legendaire").label} ou ${rarityOf("mythique").label} possédées.`,
  captures: "Le nombre de cartes capturées.",
  trades: "Le nombre d'échanges conclus.",
  elo: "Le classement des combats.",
  star: "Les personnes qui apparaissent sur le plus de cartes. On peut s'en retirer dans « Vie privée ».",
  party: "Les points gagnés en relevant les défis des soirées.",
};

const PERIOD_LABEL: Record<LeaderboardPeriod, string> = { all: "Depuis toujours", week: "7 derniers jours" };

export function SocBoards() {
  const { gid, errorText } = useHub();
  const [overview, setOverview] = useState<{ boards: Leaderboard[]; metrics: MetricsMeta } | null>(null);
  const [metric, setMetric] = useState<LeaderboardMetric | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setOverview(await api<{ boards: Leaderboard[]; metrics: MetricsMeta }>(`social/leaderboards?g=${encodeURIComponent(gid)}`));
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, errorText]);

  useEffect(() => {
    setOverview(null);
    setMetric(null);
    load();
  }, [load]);

  if (error && !overview) return <SocError message={error} onRetry={load} />;
  if (!overview) return <SocLoading label="On compte les points…" />;

  if (metric) return <SocBoardDetail metric={metric} meta={overview.metrics[metric]} onBack={() => setMetric(null)} />;

  return (
    <section className="stack" aria-labelledby="soc-boards-title">
      <div className="soc-head">
        <h2 id="soc-boards-title">Classements</h2>
        <button type="button" className="btn ghost small" onClick={load}>
          Rafraîchir
        </button>
      </div>
      <div className="soc-board-grid">
        {overview.boards.map((b) => (
          <article key={b.metric} className="soc-board-card">
            <header>
              <span className="soc-board-emoji" aria-hidden="true">
                {METRIC_EMOJI[b.metric]}
              </span>
              <div>
                <h3>{b.title}</h3>
                {b.me ? (
                  <span className="soc-myrank">
                    Toi : #{b.me.rank} · {b.me.score} {b.unit}
                  </span>
                ) : (
                  <span className="muted small">{b.metric === "star" ? "Tu n'y apparais pas" : "Pas encore classé·e"}</span>
                )}
              </div>
            </header>
            {b.entries.length === 0 || b.entries.every((e) => e.score === 0) ? (
              <p className="muted small">Personne n'a encore marqué de points. La place est libre !</p>
            ) : (
              <ol className="soc-mini-board">
                {b.entries.map((e) => (
                  <li key={e.userId} className={e.userId === b.me?.userId ? "me" : undefined}>
                    <span className="soc-rank-num">{medal(e.rank)}</span>
                    <span className="soc-name">{e.username}</span>
                    <b>{e.score}</b>
                  </li>
                ))}
              </ol>
            )}
            <button type="button" className="btn ghost small" onClick={() => setMetric(b.metric)}>
              Voir le classement complet
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function medal(rank: number) {
  return rank === 1 ? "🥇" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : `#${rank}`;
}

function SocBoardDetail({ metric, meta, onBack }: { metric: LeaderboardMetric; meta: MetricsMeta[LeaderboardMetric]; onBack: () => void }) {
  const { gid, errorText } = useHub();
  const [period, setPeriod] = useState<LeaderboardPeriod>("all");
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    setBoard(null);
    try {
      const r = await api<{ board: Leaderboard }>(`social/leaderboards?g=${encodeURIComponent(gid)}&metric=${metric}&period=${period}`);
      setBoard(r.board);
    } catch (e) {
      setError(errorText(e));
    }
  }, [gid, metric, period, errorText]);

  useEffect(() => {
    load();
  }, [load]);

  const podium = board ? board.entries.filter((e) => e.rank <= 3 && e.score > 0).slice(0, 3) : [];
  const rest = board ? board.entries.filter((e) => !podium.includes(e)) : [];
  const meInList = board?.me ? board.entries.some((e) => e.userId === board.me!.userId) : true;

  return (
    <section className="stack" aria-labelledby="soc-board-title">
      <div>
        <button type="button" className="soc-link-btn" onClick={onBack}>
          ← Tous les classements
        </button>
      </div>
      <div className="soc-board-hero">
        <span className="soc-board-emoji big" aria-hidden="true">
          {METRIC_EMOJI[metric]}
        </span>
        <div>
          <h2 id="soc-board-title">{meta.title}</h2>
          <p className="muted small">{METRIC_BLURB[metric]}</p>
        </div>
      </div>
      {meta.periods.length > 1 && (
        <div className="chips" role="group" aria-label="Période">
          {meta.periods.map((p) => (
            <button key={p} type="button" className="chip" aria-pressed={period === p} onClick={() => setPeriod(p)}>
              {PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite" aria-busy={!board && !error}>
        {error && <SocError message={error} onRetry={load} />}
        {!board && !error && <SocLoading />}
        {board && (
          <div className="stack">
            {podium.length > 0 ? (
              <ol className="soc-podium" aria-label="Podium">
                {/* Ordre du DOM = ordre des rangs ; la marche du ou de la première passe au centre en CSS. */}
                {[0, 1, 2].map((i) => podium[i]).map((e, i) =>
                  e ? (
                    <li key={e.userId} className={`soc-step p${Math.min(3, i + 1)}${e.userId === board.me?.userId ? " me" : ""}`} style={{ order: [1, 0, 2][i] }}>
                      <span className="soc-avatar" aria-hidden="true">
                        {e.username.slice(0, 1).toUpperCase()}
                      </span>
                      <b className="soc-step-name">{e.username}</b>
                      <span className="soc-step-score">
                        {e.score} {board.unit}
                      </span>
                      <span className="soc-step-block">
                        <span className="soc-sr">Rang </span>
                        {e.rank}
                      </span>
                    </li>
                  ) : (
                    <li key={`empty-${i}`} className="soc-step empty" aria-hidden="true" style={{ order: [1, 0, 2][i] }} />
                  ),
                )}
              </ol>
            ) : (
              <SocEmpty emoji="🏁" title="Tout le monde est sur la ligne de départ">
                Personne n&apos;a encore marqué de points sur cette période.
              </SocEmpty>
            )}
            {rest.length > 0 && (
              <ol className="soc-board-list" start={rest[0].rank}>
                {rest.map((e) => (
                  <SocBoardRow key={e.userId} entry={e} unit={board.unit} me={e.userId === board.me?.userId} />
                ))}
              </ol>
            )}
            {board.me && !meInList && (
              <>
                <div className="soc-gap" aria-hidden="true">
                  ⋯
                </div>
                <ol className="soc-board-list" start={board.me.rank}>
                  <SocBoardRow entry={board.me} unit={board.unit} me />
                </ol>
              </>
            )}
            {!board.me && metric === "star" && (
              <p className="muted small">Tu n&apos;apparais pas dans ce classement : c&apos;est réglé dans l&apos;onglet « Vie privée ».</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function SocBoardRow({ entry, unit, me }: { entry: LeaderboardEntry; unit: string; me: boolean }) {
  return (
    <li className={`soc-board-row${me ? " me" : ""}`} aria-current={me ? "true" : undefined}>
      <span className="soc-rank-num">#{entry.rank}</span>
      <span className="soc-name">
        {me ? `${entry.username} (toi)` : entry.username}
        {entry.detail && <span className="muted small"> · {entry.detail}</span>}
      </span>
      <b>
        {entry.score} <span className="muted small">{unit}</span>
      </b>
    </li>
  );
}
