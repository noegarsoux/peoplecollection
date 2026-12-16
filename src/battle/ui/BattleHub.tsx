"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { TYPES, TYPE_INFO, beats, rarityOf } from '../../../lib/game';
import { toBattleCard, type CardLike } from '../adapter';
import { acceptMatch, createMatch, declineMatch, getMatch, listMatches } from '../client/api';
import { createRemoteDriver } from '../client/remote-driver';
import { GUARD_COST, MOVES } from '../data/moves';
import { PASSIVES, SYNERGIES } from '../data/passives';
import { STATUSES } from '../data/statuses';
import { VENUES } from '../data/venues';
import { createBattle, RULES } from '../engine';
import type { BattleDriver, ListResponse, MatchMode, MatchSummary, MatchView, Pace } from '../protocol';
import type { Fighter } from '../types';
import BattleArena, { FighterCard } from './BattleArena';
import './baston.css';

export type HubCard = CardLike & { ownerId: string };

export interface BattleHubProps {
  groupId: string;
  me: { id: string; username: string };
  members: { userId: string; username: string; elo: number; wins: number; losses: number }[];
  cards: HubCard[];
  /** Équipe de défense enregistrée (ids de cartes). */
  team: string[];
  bots: { id: string; label: string; reward: number }[];
  refresh: () => Promise<void>;
  notify: (m: string) => void;
  saveTeam: (cardIds: string[]) => Promise<void>;
}

/** Aperçu « combat » d'une carte : on laisse le moteur la construire pour être sûr d'afficher la vérité. */
function preview(card: HubCard): Fighter {
  const input = toBattleCard(card);
  return createBattle({ seed: 1, venue: 'appart', sides: [{ playerId: 'x', name: 'x', cards: [input] }, { playerId: 'y', name: 'y', cards: [input] }] }).state.sides.a.team[0];
}

const ago = (t: number) => {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} j`;
};
const MODE_LABEL: Record<MatchMode, string> = { bot: 'Entraînement', ghost: 'Défi fantôme', duel: 'Duel' };

export default function BattleHub({ groupId, me, members, cards, team: savedTeam, bots, refresh, notify, saveTeam }: BattleHubProps) {
  const mine = useMemo(() => cards.filter((c) => c.ownerId === me.id), [cards, me.id]);
  const fighters = useMemo(() => new Map(mine.map((c) => [c.id, preview(c)])), [mine]);
  const [team, setTeam] = useState<string[]>(() => savedTeam.filter((id) => mine.some((c) => c.id === id)).slice(0, RULES.teamSize));
  const [list, setList] = useState<ListResponse | null>(null);
  const [arena, setArena] = useState<{ driver: BattleDriver; title: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fiche, setFiche] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [pace, setPace] = useState<Pace>('live');

  useEffect(() => {
    // Une carte échangée ou supprimée sort de l'équipe.
    setTeam((t) => t.filter((id) => fighters.has(id)));
  }, [fighters]);

  const load = useCallback(async () => {
    try {
      setList(await listMatches(groupId));
    } catch {
      /* on réessaiera au prochain passage */
    }
  }, [groupId]);

  useEffect(() => {
    if (arena) return;
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 10_000);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [arena, load]);

  const open = (match: MatchView) => {
    const foeName = match.players[match.you === 'a' ? 'b' : 'a'].name;
    setArena({ driver: createRemoteDriver(match), title: `${MODE_LABEL[match.mode]} · ${foeName}` });
  };
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setErr('');
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      setErr(e?.message || 'Ça a planté, réessaie.');
    } finally {
      setBusy(false);
    }
  };
  const start = (mode: MatchMode, opponent: string, p?: Pace) =>
    run(async () => {
      const match = await createMatch({ groupId, mode, opponent, cardIds: team, pace: p });
      if (match.status === 'active' && match.state) open(match);
      else {
        notify('Défi envoyé ! Tu seras prévenu ici dès qu’il est accepté.');
        await load();
      }
    });
  const resume = (id: string) =>
    run(async () => {
      const match = await getMatch(id, 0);
      if (match.state) open(match);
      else notify("Ce défi n'a pas encore été accepté.");
    });
  const accept = (id: string) =>
    run(async () => {
      const match = await acceptMatch({ matchId: id, cardIds: team });
      if (match.state) open(match);
    });
  const decline = (id: string) =>
    run(async () => {
      await declineMatch({ matchId: id });
      await load();
    });
  const closeArena = () => {
    arena?.driver.dispose();
    setArena(null);
    void refresh();
  };

  if (arena) return <BattleArena driver={arena.driver} title={arena.title} onExit={closeArena} />;

  const toggle = (id: string) => setTeam((t) => (t.includes(id) ? t.filter((x) => x !== id) : t.length >= RULES.teamSize ? t : [...t, id]));
  const picked = team.map((id) => fighters.get(id)).filter(Boolean) as Fighter[];
  const ready = picked.length > 0;
  const saved = JSON.stringify(team) === JSON.stringify(savedTeam);
  const counts = new Map<string, number>();
  for (const f of picked) counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
  const synergies: string[] = [];
  for (const n of counts.values()) if (n >= 3) synergies.push('clan');
    else if (n === 2) synergies.push('duo');
  if (picked.length >= 3 && counts.size === picked.length) synergies.push('heteroclite');
  const strong = [...new Set(picked.map((f) => beats(f.type)))];
  const weak = TYPES.filter((t) => picked.some((f) => beats(t) === f.type));
  const opponents = members.filter((m) => m.userId !== me.id && cards.some((c) => c.ownerId === m.userId));
  const ficheFighter = fiche ? fighters.get(fiche) : null;

  const summaryRow = (m: MatchSummary, actions: React.ReactNode) => (
    <div className="item" key={m.id}>
      <span>
        <b>{m.foeName}</b>{' '}
        <span className="muted small">
          · {MODE_LABEL[m.mode]}
          {m.pace === 'slow' ? ' par correspondance' : m.pace === 'live' ? ' en direct' : ''}
          {m.status === 'active' ? ` · tour ${m.turn}` : ''} · {ago(m.updatedAt)}
        </span>
      </span>
      <span className="row" style={{ gap: 6 }}>{actions}</span>
    </div>
  );

  return (
    <div className="bst-hub">
      <div className="section-head">
        <h2>Ton équipe</h2>
        <button className="btn ghost small" onClick={() => setHelp(true)}>Comment ça marche ?</button>
      </div>
      {mine.length === 0 ? (
        <div className="panel"><p>Il te faut au moins une carte pour te battre. Va prendre une photo !</p></div>
      ) : (
        <>
          <p className="muted small" style={{ marginBottom: 12 }}>
            Jusqu'à 3 cartes, dans l'ordre d'entrée sur le terrain. Touche un emplacement rempli pour voir sa fiche de combat.
          </p>
          <div className="bst-slots">
            {Array.from({ length: RULES.teamSize }, (_, i) => {
              const f = picked[i];
              return f ? (
                <button type="button" key={i} className="bst-pick-slot bst-filled" onClick={() => setFiche(f.cardId)}>
                  <span className="bst-order">{i + 1}</span>
                  <FighterCard f={f} />
                  <b>{f.name}</b>
                  <span>{f.maxHp} PV · {f.type}</span>
                </button>
              ) : (
                <div key={i} className="bst-pick-slot">
                  <span style={{ fontSize: 26 }}>＋</span>
                  {i === 0 ? 'Ton premier combattant' : 'Emplacement libre'}
                </div>
              );
            })}
          </div>
          {picked.length > 0 && (
            <div className="bst-tags">
              {synergies.map((s) => (
                <span key={s} className="bst-tag bst-tag-good" title={SYNERGIES[s].desc}>✦ {SYNERGIES[s].name}</span>
              ))}
              {strong.map((t) => <span key={`s-${t}`} className="bst-tag">▲ bat {t}</span>)}
              {weak.map((t) => <span key={`w-${t}`} className="bst-tag bst-tag-bad">▼ craint {t}</span>)}
            </div>
          )}
          <div className="bst-roster">
            {mine.map((c) => {
              const f = fighters.get(c.id)!;
              const idx = team.indexOf(c.id);
              return (
                <button type="button" key={c.id} className={`bst-roster-item${idx >= 0 ? ' bst-picked' : ''}`} onClick={() => toggle(c.id)} aria-pressed={idx >= 0}>
                  {idx >= 0 && <span className="bst-order">{idx + 1}</span>}
                  <FighterCard f={f} />
                  <span>Niv. {f.level} · {rarityOf(f.rarity).label}</span>
                </button>
              );
            })}
          </div>
          {!saved && ready && (
            <button
              className="btn dark block"
              style={{ marginTop: 14 }}
              disabled={busy}
              onClick={() => run(async () => { await saveTeam(team); await refresh(); notify('Équipe de défense enregistrée.'); })}
            >
              Enregistrer comme équipe de défense
            </button>
          )}
        </>
      )}

      {err && <div className="error" style={{ marginTop: 14 }}>{err}</div>}

      {list && list.incoming.length > 0 && (
        <>
          <div className="section-head"><h2>Défis reçus</h2></div>
          <div className="list">
            {list.incoming.map((m) =>
              summaryRow(m, (
                <>
                  <button className="btn small" disabled={!ready || busy} onClick={() => accept(m.id)}>Accepter</button>
                  <button className="btn small ghost" disabled={busy} onClick={() => decline(m.id)}>Refuser</button>
                </>
              )),
            )}
          </div>
        </>
      )}

      {list && list.active.length > 0 && (
        <>
          <div className="section-head"><h2>En cours</h2></div>
          <div className="list">
            {list.active.map((m) =>
              summaryRow(
                m,
                m.status === 'pending' ? (
                  <span className="muted small">En attente de réponse</span>
                ) : (
                  <button className={`btn small${m.yourTurn ? '' : ' dark'}`} disabled={busy} onClick={() => resume(m.id)}>
                    {m.yourTurn ? 'À toi de jouer' : 'Reprendre'}
                  </button>
                ),
              ),
            )}
          </div>
        </>
      )}

      <div className="section-head"><h2>Choisis ta baston</h2></div>
      <div className="bst-modes">
        <div className="bst-mode">
          <div className="bst-mode-head">
            <span className="bst-mode-emoji">⚔️</span>
            <div>
              <h3>Duel entre potes</h3>
              <p>Vous choisissez vos coups en même temps, en secret. Classé.</p>
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button className="chip" aria-pressed={pace === 'live'} onClick={() => setPace('live')}>En direct · 45 s par tour</button>
            <button className="chip" aria-pressed={pace === 'slow'} onClick={() => setPace('slow')}>Par correspondance · 24 h</button>
          </div>
          {opponents.length ? opponents.map((o) => (
            <div className="bst-foe-row" key={o.userId}>
              <span><b>{o.username}</b> <span className="muted small">· {o.elo} pts · {o.wins}V {o.losses}D</span></span>
              <button className="btn small" disabled={!ready || busy} onClick={() => start('duel', o.userId, pace)}>Défier</button>
            </div>
          )) : <p className="muted small">Personne d'autre n'a encore de carte dans ce groupe.</p>}
        </div>

        <div className="bst-mode">
          <div className="bst-mode-head">
            <span className="bst-mode-emoji">👻</span>
            <div>
              <h3>Défi fantôme</h3>
              <p>Affronte tout de suite l'équipe de défense d'un pote, pilotée par l'IA. Classé, même s'il dort.</p>
            </div>
          </div>
          {opponents.length ? opponents.map((o) => (
            <div className="bst-foe-row" key={o.userId}>
              <span><b>{o.username}</b> <span className="muted small">· {o.elo} pts</span></span>
              <button className="btn small dark" disabled={!ready || busy} onClick={() => start('ghost', o.userId)}>Attaquer</button>
            </div>
          )) : <p className="muted small">Dès qu'un pote a une carte, tu peux attaquer son équipe.</p>}
        </div>

        <div className="bst-mode">
          <div className="bst-mode-head">
            <span className="bst-mode-emoji">🥊</span>
            <div>
              <h3>Entraînement</h3>
              <p>Des adversaires contrôlés par l'IA pour gagner des jetons et de l'XP.</p>
            </div>
          </div>
          <div className="bst-row-btns">
            {bots.map((b) => (
              <button key={b.id} className="btn small dark" disabled={!ready || busy} onClick={() => start('bot', b.id)}>
                {b.label} · {b.reward} jetons
              </button>
            ))}
          </div>
        </div>
      </div>

      {list && list.history.length > 0 && (
        <>
          <div className="section-head"><h2>Dernières bastons</h2></div>
          <div className="list">
            {list.history.map((m) => {
              const r = m.result;
              const won = r?.winner === m.you;
              const draw = r?.winner === 'draw';
              const elo = r ? (m.you === 'a' ? r.eloDelta : -r.eloDelta) : 0;
              return (
                <div className="item" key={m.id}>
                  <span>
                    <b style={{ color: draw ? 'var(--muted)' : won ? '#2fb8a6' : 'var(--red)' }}>
                      {m.status === 'declined' ? 'Refusé' : m.status === 'expired' ? 'Expiré' : draw ? 'Égalité' : won ? 'Victoire' : 'Défaite'}
                    </b>{' '}
                    contre {m.foeName} <span className="muted small">· {MODE_LABEL[m.mode]}{elo ? ` · ${elo > 0 ? '+' : ''}${elo} pts` : ''}</span>
                  </span>
                  <span className="muted small">{ago(m.updatedAt)}</span>
                </div>
              );
            })}
          </div>
        </>
      )}

      {ficheFighter && (
        <div className="bst-modal-wrap" onClick={() => setFiche(null)}>
          <div className="bst-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bst-modal-head">
              <h2>{ficheFighter.name}</h2>
              <button className="btn ghost small" onClick={() => setFiche(null)}>Fermer</button>
            </div>
            <p className="muted small">
              {ficheFighter.type} · {rarityOf(ficheFighter.rarity).label} · Niv. {ficheFighter.level} · {ficheFighter.maxHp} PV · ATQ {ficheFighter.stats.atk} · DEF {ficheFighter.stats.def} · VIT {ficheFighter.stats.spd}
            </p>
            <div className="bst-fiche">
              <div className="bst-fiche-move">
                <b>Talent : {PASSIVES[ficheFighter.type].name}</b>
                {PASSIVES[ficheFighter.type].desc}
              </div>
              {ficheFighter.moves.map((id) => {
                const m = MOVES[id];
                return (
                  <div className="bst-fiche-move" key={id}>
                    <b>{m.ultimate ? '★ ' : ''}{ficheFighter.moveNames[id] ?? m.name}</b>
                    <small>
                      {m.ultimate ? 'Moment de gloire (100 de hype)' : m.cost ? `${m.cost} énergie${m.cost > 1 ? 's' : ''}` : 'Gratuit'}
                      {m.power > 0 ? ` · puissance ${m.power}` : ''}
                      {m.cooldown ? ` · recharge ${m.cooldown} tour${m.cooldown > 1 ? 's' : ''}` : ''}
                    </small>
                    <div>{m.desc}</div>
                  </div>
                );
              })}
            </div>
            <button className="btn ghost" onClick={() => { toggle(ficheFighter.cardId); setFiche(null); }}>Retirer de l'équipe</button>
          </div>
        </div>
      )}

      {help && (
        <div className="bst-modal-wrap" onClick={() => setHelp(false)}>
          <div className="bst-modal" onClick={(e) => e.stopPropagation()}>
            <div className="bst-modal-head">
              <h2>Comment ça marche</h2>
              <button className="btn ghost small" onClick={() => setHelp(false)}>Fermer</button>
            </div>
            <div className="bst-help">
              <p>3 contre 3, un combattant sur le terrain par camp. À chaque tour, les deux joueurs choisissent en secret : une capacité, la garde ou un changement. Le plus rapide frappe en premier.</p>
              <h3>La roue des types</h3>
              <div className="bst-wheel">
                {TYPES.map((t, i) => (
                  <span key={t} style={{ background: TYPE_INFO[t].color }}>{t}{i < TYPES.length - 1 ? ' ▸' : ' ▸ ' + TYPES[0]}</span>
                ))}
              </div>
              <p className="muted small">Chaque type inflige ×1,5 au suivant et ×0,75 au précédent.</p>
              <h3>Énergie, hype et garde</h3>
              <ul>
                <li>Tu gagnes {RULES.energyPerTurn} énergies par tour (max {RULES.maxEnergy}). L'attaque de base est gratuite.</li>
                <li>La hype monte quand tu cognes et quand tu encaisses. À {RULES.ultimateHype}, ton combattant actif peut lancer son Moment de gloire.</li>
                <li>La garde coûte {GUARD_COST} énergie, bloque 70 % des dégâts et tous les effets du coup. Impossible deux tours de suite.</li>
                <li>À partir du tour {RULES.suddenDeathTurn}, c'est la fin de soirée : tout le monde perd des PV, de plus en plus vite.</li>
              </ul>
              <h3>Talents de type</h3>
              <ul>
                {TYPES.map((t) => <li key={t}><b>{t}</b> · {PASSIVES[t].name} : {PASSIVES[t].desc}</li>)}
              </ul>
              <h3>Synergies d'équipe</h3>
              <ul>
                {Object.values(SYNERGIES).map((s) => <li key={s.name}><b>{s.name}</b> · {s.desc}</li>)}
              </ul>
              <h3>Lieux</h3>
              <ul>
                {Object.values(VENUES).map((v) => <li key={v.id}><b>{v.emoji} {v.name}</b> · +15 % de dégâts pour {v.boosts.join(' et ')}. {v.rule}</li>)}
              </ul>
              <h3>Statuts</h3>
              <ul>
                {Object.values(STATUSES).map((s) => <li key={s.id}><b>{s.emoji} {s.name}</b> · {s.desc}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
