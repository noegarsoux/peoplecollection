"use client";
import { useMemo, useState } from 'react';
import type { Card } from '../../../lib/game';
import { toBattleCard, type CardLike } from '../adapter';
import { createLocalDriver } from '../client/local-driver';
import { VENUES } from '../data/venues';
import { createBattle } from '../engine';
import type { BattleDriver, Difficulty, MatchResult } from '../protocol';
import type { VenueId } from '../types';
import BattleArena, { FighterCard } from './BattleArena';
import './baston.css';

const card = (id: string, nickname: string, title: string, type: Card['type'], rarity: Card['rarity'], stats: [number, number, number, number], kind: Card['abilities'][number]['kind'], names: [string, string], xp = 0, holo = false): CardLike => ({
  id,
  nickname,
  title,
  type,
  rarity,
  holo,
  xp,
  stats: { pv: stats[0], atk: stats[1], def: stats[2], vit: stats[3] },
  abilities: [
    { name: names[0], description: '', kind: 'frappe', power: 1, cost: 0 },
    { name: names[1], description: '', kind, power: 1, cost: 3 },
  ],
});

const MINE: CardLike[] = [
  card('demo-lea', 'Léa', 'Reine du dancefloor', 'Danseur', 'epique', [62, 78, 58, 94], 'frappe', ['Déhanché', 'Salto arrière'], 220, true),
  card('demo-max', 'Max', 'Roi du barbecue', 'Gourmand', 'rare', [84, 62, 68, 44], 'soin', ['Coup de pince', 'Merguez miracle'], 90),
  card('demo-ines', 'Inès', 'Cerveau de la bande', 'Stratège', 'legendaire', [78, 96, 82, 76], 'bouclier', ['Remarque cinglante', 'Tableau Excel'], 400),
];
const THEIRS: CardLike[] = [
  card('demo-tom', 'Tom', 'DJ autoproclamé', 'Ambianceur', 'rare', [60, 82, 52, 64], 'zone', ['Drop surprise', 'Mur de son'], 120),
  card('demo-jade', 'Jade', 'Regard qui tue', 'Charmeur', 'epique', [70, 74, 66, 82], 'drain', ['Sourire en coin', 'Numéro de charme'], 250, true),
  card('demo-sam', 'Sam', 'Jamais couché', 'Nocturne', 'mythique', [92, 100, 90, 98], 'etourdir', ['Bâillement', 'Lampe torche'], 500),
];

export default function Demo({ seed, venue, difficulty, hype, auto }: { seed?: number; venue?: string; difficulty?: string; hype?: number; auto?: boolean }) {
  const [level, setLevel] = useState<Difficulty>(difficulty === 'facile' || difficulty === 'dur' ? difficulty : 'moyen');
  const [last, setLast] = useState<MatchResult | null>(null);
  const start = (): BattleDriver =>
    createLocalDriver({
      you: { name: 'Toi', cards: MINE.map(toBattleCard) },
      foe: { name: 'La bande à Tom', cards: THEIRS.map(toBattleCard) },
      difficulty: level,
      seed,
      venue: venue && venue in VENUES ? (venue as VenueId) : undefined,
      debugHype: hype,
    });
  const [driver, setDriver] = useState<BattleDriver | null>(() => (auto ? start() : null));
  const teams = useMemo(() => {
    const s = createBattle({ seed: 1, venue: 'appart', sides: [{ playerId: 'a', name: 'a', cards: MINE.map(toBattleCard) }, { playerId: 'b', name: 'b', cards: THEIRS.map(toBattleCard) }] }).state;
    return { mine: s.sides.a.team, theirs: s.sides.b.team };
  }, []);

  if (driver) {
    return (
      <BattleArena
        driver={driver}
        title="Démo · Toi vs La bande à Tom"
        onExit={(r) => {
          driver.dispose();
          setLast(r);
          setDriver(null);
        }}
      />
    );
  }
  return (
    <main className="bst-demo">
      <h1>Baston, la démo</h1>
      <p className="muted">Un combat 3 contre 3 contre l'IA, entièrement dans ton navigateur. Aucune récompense, juste pour tester.</p>
      {last && <div className="panel"><p>Dernier combat : <b>{last.winner === 'draw' ? 'égalité' : last.winner === 'a' ? 'victoire' : 'défaite'}</b> en {last.turns} tours.</p></div>}
      <h3>Ton équipe</h3>
      <div className="bst-demo-team">{teams.mine.map((f) => <FighterCard key={f.slot} f={f} />)}</div>
      <h3>En face</h3>
      <div className="bst-demo-team">{teams.theirs.map((f) => <FighterCard key={f.slot} f={f} />)}</div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {(['facile', 'moyen', 'dur'] as Difficulty[]).map((d) => (
          <button key={d} className="chip" aria-pressed={level === d} onClick={() => setLevel(d)}>IA {d}</button>
        ))}
      </div>
      <button className="btn" id="bst-demo-start" onClick={() => setDriver(start())}>Lancer la baston</button>
    </main>
  );
}
