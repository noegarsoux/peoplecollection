"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { levelFromXp, rarityIndex, rarityOf } from "@/lib/game";
import { api, Sheet, type ClientCard } from "@/components/ui";
import { ECONOMY } from "../config";
import { fusionKey } from "../cards";
import { higherRarity } from "../engine";
import type { Notification, Reward } from "../types";
import type { EconomyView } from "../view";

type Props = {
  gid: string;
  meId: string;
  cards: ClientCard[];
  names: Record<string, string>;
  onClose: () => void;
  /** Recharge l'état de la base (jetons, cartes) après une action. */
  refresh: () => void;
  notify: (msg: string) => void;
};

type ActionResult = { state: EconomyView; notifications?: Notification[]; coinsPaid?: number };

/** Petit résumé lisible d'une récompense. */
export function rewardText(r: Reward | null | undefined): string {
  if (!r) return "";
  const parts: string[] = [];
  if (r.coins) parts.push(`${r.coins} jetons`);
  if (r.eclats) parts.push(`${r.eclats} éclats`);
  if (r.films) parts.push(`${r.films} pellicule${r.films > 1 ? "s" : ""}`);
  if (r.xp) parts.push(`${Math.round(r.xp)} XP`);
  if (r.title) parts.push(`titre « ${r.title} »`);
  if (r.cosmetic) parts.push(r.cosmetic.startsWith("dos:") ? "dos de carte exclusif" : "cadre exclusif");
  return parts.join(" · ");
}

/** Phrase courte pour un toast. */
export function notificationText(n: Notification): string | null {
  switch (n.kind) {
    case "level_up": return `Niveau ${n.level} ! ${rewardText(n.reward)}`;
    case "achievement": return `Succès « ${n.name} » ${["", "Bronze", "Argent", "Or", "Platine"][n.tier]} !`;
    case "quest_completed": return `Quête terminée : ${n.label}`;
    case "season_tier": return `Palier ${n.tier} du pass de saison atteint`;
    case "streak": return `Série de ${n.days} jour${n.days > 1 ? "s" : ""} 🔥 ${rewardText(n.reward)}`;
    case "pity": return `La chance tourne : carte garantie ${rarityOf(n.to).label} !`;
    case "scarcity": return `Le groupe a déjà toutes ses cartes ${rarityOf(n.from).label} de la saison : celle-ci devient ${rarityOf(n.to).label}.`;
    case "new_season": return `Nouvelle saison : ${n.name} !`;
    case "soiree": return null;
  }
}

const label = (c: ClientCard) => ((c as { subjectKind?: string }).subjectKind === "inconnu" ? `inconnus ${c.type}` : c.nickname);

const fmtLeft = (ms: number) => {
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  return d > 0 ? `${d} j ${h} h` : `${h} h`;
};

export default function ProgressionSheet({ gid, meId, cards, names, onClose, refresh, notify }: Props) {
  const [v, setV] = useState<EconomyView | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      setV(await api<EconomyView>(`economy/state?g=${gid}`));
    } catch (e: any) {
      setErr(e.message);
    }
  }, [gid]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key: string, path: string, body: Record<string, unknown> = {}) => {
    setBusy(key);
    setErr("");
    try {
      const out = await api<ActionResult>(`economy/${path}`, { body: { groupId: gid, ...body } });
      setV(out.state);
      const msgs = (out.notifications ?? []).map(notificationText).filter(Boolean);
      if (out.coinsPaid) msgs.unshift(`+${out.coinsPaid} jetons`);
      if (msgs.length) notify(msgs.slice(0, 2).join(" · "));
      refresh();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };

  // Trios fusionnables et cartes prêtes à évoluer, calculés sur la collection du joueur.
  const mine = useMemo(() => cards.filter((c) => c.ownerId === meId), [cards, meId]);
  const trios = useMemo(() => {
    const groups = new Map<string, ClientCard[]>();
    for (const c of mine) {
      if (rarityIndex(c.rarity) >= rarityIndex(ECONOMY.cards.fusion.maxResult)) continue;
      const k = `${fusionKey(c)}|${c.rarity}`;
      groups.set(k, [...(groups.get(k) ?? []), c]);
    }
    return [...groups.values()].filter((g) => g.length >= 3).map((g) => g.sort((a, b) => b.xp - a.xp).slice(0, 3));
  }, [mine]);
  const evolvable = useMemo(
    () =>
      mine
        .map((c) => ({ c, stage: ((c as any).stage as number) ?? 0 }))
        .filter(({ c, stage }) => ECONOMY.cards.evolution[stage] && levelFromXp(c.xp) >= ECONOMY.cards.evolution[stage].minLevel),
    [mine],
  );

  if (!v)
    return (
      <Sheet onClose={onClose} label="Progression">
        {err ? <p className="error">{err}</p> : <div className="loader"><div className="spin" /></div>}
      </Sheet>
    );

  const s = v.season;
  const intoTier = s.points - s.tier * s.pointsPerTier;
  const claimable = s.tiers.filter((t) => t.unlocked && !t.claimed);

  return (
    <Sheet onClose={onClose} label="Progression">
      <style>{CSS}</style>
      <div className="eco">
        {err && <p className="error" role="alert">{err}</p>}

        {/* --- Niveau --- */}
        <section className="eco-hero">
          <div className="eco-level" style={{ ["--p" as any]: v.level.ratio }}>
            <span>{v.level.level}</span>
          </div>
          <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
            <strong className="eco-title">{v.title ?? "Sans titre"}</strong>
            <div className="eco-bar" aria-label={`XP ${v.level.intoLevel} sur ${v.level.needed}`}>
              <i style={{ width: `${Math.round(v.level.ratio * 100)}%` }} />
            </div>
            <span className="muted small">
              {v.level.intoLevel} / {v.level.needed} XP · {v.eclats} éclats · série {v.streak.current} 🔥
            </span>
          </div>
        </section>
        {v.soiree && <p className="eco-soiree">Mode soirée actif : XP ×{String(ECONOMY.soiree.xpMultiplier).replace(".", ",")} sur les captures, la chance monte deux fois plus vite.</p>}
        {v.titles.length > 0 && (
          <div className="chips" aria-label="Titres">
            {v.titles.map((t) => (
              <button key={t} className="chip" aria-pressed={v.title === t} disabled={!!busy} onClick={() => act("title", "title", { title: v.title === t ? null : t })}>
                {t}
              </button>
            ))}
          </div>
        )}

        {/* --- Saison --- */}
        <section className="panel stack eco-season">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <span className="muted small">Saison {s.id} · fin dans {fmtLeft(s.endsAt - v.now)}</span>
              <h2 style={{ margin: 0 }}>{s.name}</h2>
            </div>
            <span className="eco-tier">Palier {s.tier}/{s.maxTier}</span>
          </div>
          <p className="small" style={{ margin: 0 }}>{s.blurb}</p>
          {s.tier < s.maxTier && (
            <div className="eco-bar"><i style={{ width: `${Math.round((intoTier / s.pointsPerTier) * 100)}%` }} /></div>
          )}
          <div className="eco-tiers" role="list">
            {s.tiers.map((t) => (
              <div key={t.tier} role="listitem" className={`eco-tierbox${t.unlocked ? " on" : ""}${t.claimed ? " done" : ""}${t.reward.title || t.reward.cosmetic ? " big" : ""}`}>
                <b>{t.tier}</b>
                <span>{rewardText(t.reward)}</span>
                {t.unlocked && !t.claimed && (
                  <button className="btn small" disabled={!!busy} onClick={() => act(`tier${t.tier}`, "season/claim", { tier: t.tier })}>Prendre</button>
                )}
                {t.claimed && <span aria-label="Récupéré">✓</span>}
              </div>
            ))}
          </div>
          {claimable.length > 1 && <p className="muted small" style={{ margin: 0 }}>{claimable.length} paliers à récupérer.</p>}
          <div className="row small">
            <span className="pill eco-rare">{rarityOf("legendaire").plural} du groupe {s.scarcity.legendaire.used}/{s.scarcity.legendaire.cap}</span>
            <span className="pill eco-rare">{rarityOf("mythique").label} {s.scarcity.mythique.used}/{s.scarcity.mythique.cap}</span>
          </div>
          {s.leaderboard.length > 0 && (
            <ol className="eco-board">
              {s.leaderboard.slice(0, 5).map((r, i) => (
                <li key={r.playerId} className={r.playerId === meId ? "me" : ""}>
                  <span>{["🥇", "🥈", "🥉"][i] ?? `${i + 1}.`} {names[r.playerId] ?? "?"}</span>
                  <b>{r.points} pts</b>
                </li>
              ))}
            </ol>
          )}
        </section>

        {/* --- Quêtes --- */}
        {(["daily", "weekly"] as const).map((kind) => (
          <section key={kind} className="stack" style={{ gap: 10 }}>
            <div className="section-head" style={{ margin: "8px 0 0" }}>
              <h2 style={{ margin: 0 }}>{kind === "daily" ? "Quêtes du jour" : "Quêtes de la semaine"}</h2>
              {kind === "daily" && <span className="muted small">{v.quests.rerollsLeft ? "1 changement gratuit" : `changer : ${v.quests.rerollPrice} jetons`}</span>}
            </div>
            {v.quests[kind].map((q) => {
              const done = q.progress >= q.target;
              return (
                <div key={q.id} className={`panel eco-quest${q.claimed ? " claimed" : ""}`}>
                  <div className="stack" style={{ gap: 6, flex: 1, minWidth: 0 }}>
                    <strong>{q.label}</strong>
                    <div className="eco-bar"><i style={{ width: `${Math.round((q.progress / q.target) * 100)}%` }} /></div>
                    <span className="muted small">{q.progress}/{q.target} · {rewardText(q.reward)}</span>
                  </div>
                  {q.claimed ? (
                    <span className="eco-check">✓</span>
                  ) : done ? (
                    <button className="btn small" disabled={!!busy} onClick={() => act(q.id, "quests/claim", { questId: q.id })}>Récupérer</button>
                  ) : kind === "daily" ? (
                    <button className="btn ghost small" disabled={!!busy} onClick={() => act(q.id, "quests/reroll", { questId: q.id })} aria-label="Changer de quête">↻</button>
                  ) : null}
                </div>
              );
            })}
          </section>
        ))}

        {/* --- Pellicule --- */}
        <section className="panel stack" style={{ gap: 8 }}>
          <h2 style={{ margin: 0 }}>Pellicule</h2>
          <p className="small" style={{ margin: 0 }}>
            {v.captures.today}/{v.captures.dailyCap} captures aujourd'hui (la journée repart à 6h) · {v.captures.bonusFilms} pellicule{v.captures.bonusFilms > 1 ? "s" : ""} bonus
          </p>
          <p className="muted small" style={{ margin: 0 }}>
            Anti-malchance : {rarityOf("epique").a} dans {v.captures.pity.epicIn} capture{v.captures.pity.epicIn > 1 ? "s" : ""} au plus, {rarityOf("legendaire").a} dans {v.captures.pity.legendaryIn}.
          </p>
          <button
            className="btn ghost small"
            disabled={!!busy || v.captures.filmsBoughtToday >= v.captures.maxFilmsBoughtPerDay}
            onClick={() => act("film", "films/buy")}
          >
            Acheter une pellicule bonus · {v.captures.filmPrice} jetons ({v.captures.maxFilmsBoughtPerDay - v.captures.filmsBoughtToday} restantes)
          </button>
        </section>

        {/* --- Atelier --- */}
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ margin: "8px 0 0" }}>Atelier</h2>
          {!trios.length && !evolvable.length && (
            <p className="muted small" style={{ margin: 0 }}>
              Fusion : 3 cartes de même rareté (même pote, ou inconnus du même type) donnent 1 carte de la rareté au-dessus. Évolution : une carte niveau {ECONOMY.cards.evolution[0].minLevel} devient Éveillée, niveau {ECONOMY.cards.evolution[1].minLevel} Ultime.
            </p>
          )}
          {trios.map((g) => {
            const r = g[0].rarity;
            const next = rarityOf(higherRarity(r));
            return (
              <div key={g.map((c) => c.id).join()} className="panel eco-quest">
                <div className="stack" style={{ gap: 4, flex: 1 }}>
                  <strong>Fusionner 3 × {label(g[0])} ({rarityOf(r).label})</strong>
                  <span className="muted small">→ 1 {label(g[0])} {next.label} · {ECONOMY.cards.fusion.coins[r]} jetons{ECONOMY.cards.fusion.eclats[r] ? ` + ${ECONOMY.cards.fusion.eclats[r]} éclats` : ""}</span>
                </div>
                <button className="btn small" disabled={!!busy} onClick={() => act("fuse", "cards/fuse", { cardIds: g.map((c) => c.id) })}>Fusionner</button>
              </div>
            );
          })}
          {evolvable.map(({ c, stage }) => {
            const step = ECONOMY.cards.evolution[stage];
            return (
              <div key={c.id} className="panel eco-quest">
                <div className="stack" style={{ gap: 4, flex: 1 }}>
                  <strong>{c.nickname} peut devenir {ECONOMY.cards.stageNames[stage + 1]}</strong>
                  <span className="muted small">stats ×{step.statMultiplier} · {step.coins} jetons + {step.eclats} éclats</span>
                </div>
                <button className="btn small" disabled={!!busy} onClick={() => act("evolve", "cards/evolve", { cardId: c.id })}>Faire évoluer</button>
              </div>
            );
          })}
        </section>

        {/* --- Succès --- */}
        <section className="stack" style={{ gap: 10 }}>
          <h2 style={{ margin: "8px 0 0" }}>Succès</h2>
          <div className="eco-ach">
            {v.achievements.map((a) => (
              <div key={a.id} className={`eco-achbox t${a.tier}`} title={a.description}>
                <strong>{a.name}</strong>
                <span className="small">{a.description}</span>
                <span className="muted small">
                  {a.tier ? a.tierName : a.secret ? "Secret" : "À débloquer"}
                  {a.nextTarget ? ` · ${a.value}/${a.nextTarget}` : a.tier ? " · terminé" : ""}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* --- Historique --- */}
        {v.ledger.length > 0 && (
          <details>
            <summary className="muted small">Derniers gains et dépenses</summary>
            <ul className="eco-ledger">
              {v.ledger.map((l, i) => (
                <li key={i}>
                  <span>{l.reason}</span>
                  <b className={l.delta < 0 ? "neg" : ""}>{l.delta > 0 ? "+" : ""}{l.delta} {l.currency === "coins" ? "jetons" : "éclats"}</b>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Sheet>
  );
}

const CSS = `
.eco { display: grid; gap: 16px; }
.eco h2 { font-size: 18px; }
.eco-hero { display: flex; gap: 14px; align-items: center; }
.eco-level { --p: 0; width: 68px; height: 68px; border-radius: 50%; flex: none; display: grid; place-items: center;
  background: conic-gradient(var(--red) calc(var(--p) * 360deg), var(--panel-2) 0); }
.eco-level span { width: 54px; height: 54px; border-radius: 50%; background: var(--panel); display: grid; place-items: center;
  font: 900 22px "Archivo Black", sans-serif; }
.eco-title { font-size: 17px; }
.eco-bar { height: 10px; border-radius: 99px; background: var(--panel-2); overflow: hidden; }
.eco-bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--red), var(--yellow)); border-radius: inherit; transition: width .4s; }
.eco-soiree { margin: 0; padding: 10px 14px; border-radius: 12px; font-weight: 700; color: #fff;
  background: linear-gradient(120deg, #2b1055, #7597de); }
.eco-tier { font-weight: 800; background: var(--ink); color: var(--bg); padding: 4px 10px; border-radius: 99px; }
.eco-tiers { display: flex; align-items: stretch; gap: 8px; overflow-x: auto; padding-bottom: 6px; scroll-snap-type: x mandatory; }
.eco-tierbox { flex: none; width: 112px; scroll-snap-align: start; display: grid; gap: 4px; align-content: start; padding: 10px;
  border-radius: 14px; border: 2px dashed var(--line); font-size: 12px; opacity: .55; }
.eco-tierbox b { font-size: 16px; }
.eco-tierbox .btn { min-height: 32px; padding: 0 10px; font-size: 13px; }
.eco-tierbox.on { opacity: 1; border-style: solid; border-color: var(--red); }
.eco-tierbox.done { opacity: .7; border-color: var(--line); }
/* Les gros paliers (titre, cadre) ont plus de texte : plus larges, sinon ils étirent toute la rangée en hauteur. */
.eco-tierbox.big { background: var(--panel-2); width: 200px; }
.eco-rare { background: var(--panel-2); color: var(--ink); }
.eco-board { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; }
.eco-board li { display: flex; justify-content: space-between; padding: 6px 10px; border-radius: 10px; }
.eco-board li.me { background: var(--panel-2); font-weight: 700; }
.eco-quest { display: flex; gap: 12px; align-items: center; padding: 12px 14px; }
.eco-quest.claimed { opacity: .55; }
.eco-check { font-size: 22px; color: var(--red); font-weight: 900; }
.eco-ach { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.eco-achbox { display: grid; gap: 4px; padding: 10px; border-radius: 14px; border: 2px solid var(--line); background: var(--panel); }
.eco-achbox.t1 { border-color: #c98a4b; }
.eco-achbox.t2 { border-color: #b8c2cc; }
.eco-achbox.t3 { border-color: #ffd400; box-shadow: 0 0 0 2px #ffd40055; }
.eco-achbox.t4 { border-color: #7fd8ff; background: linear-gradient(135deg, var(--panel), #7fd8ff33); }
.eco-ledger { list-style: none; padding: 0; margin: 8px 0 0; display: grid; gap: 4px; font-size: 14px; }
.eco-ledger li { display: flex; justify-content: space-between; gap: 10px; }
.eco-ledger .neg { color: var(--red); }
`;
