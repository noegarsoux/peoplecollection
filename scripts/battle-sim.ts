// Banc d'équilibrage du moteur Baston : `npx tsx scripts/battle-sim.ts [combats]`.
import { ABILITY_KINDS, RARITIES, TYPES, buildAbilities, buildCardStats, rng, type Analysis, type CardType, type RarityId } from '../lib/game';
import { toBattleCard } from '../src/battle/adapter';
import { chooseAction } from '../src/battle/ai';
import { createBattle, resolve } from '../src/battle/engine';
import type { Difficulty } from '../src/battle/protocol';
import type { BattleCardInput, BattleEvent, SideId } from '../src/battle/types';

const N = Number(process.argv[2] ?? 300);

function card(rand: () => number, id: string, type?: CardType, rarity: RarityId = 'commune', kind?: string): BattleCardInput {
  const t = type ?? TYPES[Math.floor(rand() * TYPES.length)];
  const a: Analysis = {
    title: id, type: t, aura: 5,
    bias: { pv: 1 + rand() * 9, atk: 1 + rand() * 9, def: 1 + rand() * 9, vit: 1 + rand() * 9 },
    abilities: [{ name: 'Base', description: '', kind: 'frappe' }, { name: 'Sig', description: '', kind: (kind ?? ABILITY_KINDS[Math.floor(rand() * ABILITY_KINDS.length)]) as any }],
    flavor: '', traits: [],
  };
  return toBattleCard({ id, nickname: id, title: id, type: t, rarity, stats: buildCardStats(a, rarity, rand), abilities: buildAbilities(a, rarity), xp: 0, holo: false });
}

function fight(a: BattleCardInput[], b: BattleCardInput[], seed: number, da: Difficulty = 'moyen', db: Difficulty = 'moyen') {
  let { state, events } = createBattle({ seed, sides: [{ playerId: 'a', name: 'A', cards: a }, { playerId: 'b', name: 'B', cards: b }] });
  const log: BattleEvent[] = [...events];
  let guard = 0;
  while (state.phase !== 'over' && guard++ < 400) {
    const acts: Partial<Record<SideId, any>> = {};
    if (state.awaiting.a) acts.a = chooseAction(state, 'a', da, seed + guard);
    if (state.awaiting.b) acts.b = chooseAction(state, 'b', db, seed * 3 + guard);
    ({ state, events } = resolve(state, acts));
    log.push(...events);
  }
  return { state, log };
}

const pct = (x: number, n: number) => `${((100 * x) / n).toFixed(0)} %`;
const rand = rng(42);

// 1. Vue d'ensemble 3 contre 3, cartes aléatoires de même rareté.
{
  let turns = 0, aWins = 0, draws = 0, timeouts = 0, ults = 0, sd = 0;
  const typeW: Record<string, [number, number]> = {};
  const kindW: Record<string, [number, number]> = {};
  for (let i = 0; i < N; i++) {
    const A = [0, 1, 2].map((k) => card(rand, `a${i}${k}`));
    const B = [0, 1, 2].map((k) => card(rand, `b${i}${k}`));
    const { state, log } = fight(A, B, 1000 + i);
    turns += state.turn;
    if (state.winner === 'a') aWins++;
    if (state.winner === 'draw') draws++;
    if (state.endReason === 'timeout') timeouts++;
    if (state.suddenDeath) sd++;
    ults += log.filter((e) => e.t === 'move' && e.ultimate).length;
    for (const [team, won] of [[A, state.winner === 'a'], [B, state.winner === 'b']] as const)
      for (const c of team) {
        (typeW[c.type] ??= [0, 0])[0] += won ? 1 : 0; typeW[c.type][1]++;
        const k = c.signature!.kind; (kindW[k] ??= [0, 0])[0] += won ? 1 : 0; kindW[k][1]++;
      }
  }
  console.log(`3v3 moyen/moyen sur ${N} : ${(turns / N).toFixed(1)} tours, camp a ${pct(aWins, N)}, nuls ${pct(draws, N)}, limite de tours ${pct(timeouts, N)}, fin de soirée ${pct(sd, N)}, ultimes ${(ults / N).toFixed(1)}/combat`);
  console.log('  victoire par type :', Object.entries(typeW).map(([t, [w, n]]) => `${t} ${pct(w, n)}`).join(', '));
  console.log('  victoire par signature :', Object.entries(kindW).map(([t, [w, n]]) => `${t} ${pct(w, n)}`).join(', '));
}
// 2. Avantage de type en 1 contre 1 (stats tirées au hasard).
{
  let w = 0;
  for (let i = 0; i < N; i++) {
    const t = TYPES[i % TYPES.length];
    const strong = TYPES[(TYPES.indexOf(t) + 1) % TYPES.length];
    if (fight([card(rand, `x${i}`, t)], [card(rand, `y${i}`, strong)], 5000 + i).state.winner === 'a') w++;
  }
  console.log(`1v1 avec l'avantage de type : ${pct(w, N)}`);
}
// 3. Rareté : un cran au-dessus, et mythique contre commune (3v3).
for (const [hi, lo] of [['peu-commune', 'commune'], ['rare', 'commune'], ['epique', 'rare'], ['mythique', 'commune'], ['mythique', 'legendaire']] as [RarityId, RarityId][]) {
  let w = 0;
  for (let i = 0; i < N; i++) {
    const A = [0, 1, 2].map((k) => card(rand, `h${i}${k}`, undefined, hi));
    const B = [0, 1, 2].map((k) => card(rand, `l${i}${k}`, undefined, lo));
    const flip = i % 2 === 1;
    const r = flip ? fight(B, A, 9000 + i) : fight(A, B, 9000 + i);
    if (r.state.winner === (flip ? 'b' : 'a')) w++;
  }
  console.log(`3v3 ${hi} contre ${lo} : ${pct(w, N)}`);
}
// 4. Niveaux d'IA.
for (const [da, db] of [['dur', 'moyen'], ['moyen', 'facile'], ['dur', 'facile']] as [Difficulty, Difficulty][]) {
  let w = 0;
  const n = Math.round(N / 3);
  for (let i = 0; i < n; i++) {
    const A = [0, 1, 2].map((k) => card(rand, `p${i}${k}`));
    const B = [0, 1, 2].map((k) => card(rand, `q${i}${k}`));
    const flip = i % 2 === 1;
    const r = flip ? fight(B, A, 7000 + i, db, da) : fight(A, B, 7000 + i, da, db);
    if (r.state.winner === (flip ? 'b' : 'a')) w++;
  }
  console.log(`IA ${da} contre ${db} : ${pct(w, n)}`);
}
void RARITIES;
