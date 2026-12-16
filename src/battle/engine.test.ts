import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TYPES, rng } from '../../lib/game';
import { chooseAction } from './ai';
import { MOVES, SPECIALS } from './data/moves';
import { BattleError, RULES, activeOf, createBattle, legalActions, moveOptions, replay, resolve } from './engine';
import type { Action, BattleCardInput, BattleSetup, BattleState, SideId } from './types';
import { applyEvent } from './view';

const card = (id: string, type: BattleCardInput['type'] = 'Ambianceur', over: Partial<BattleCardInput['stats']> = {}): BattleCardInput => ({
  id, name: id, type, rarity: 'commune',
  stats: { hp: 200, atk: 60, def: 60, spd: 60, ...over },
  signature: { name: 'Signature maison', kind: 'frappe' },
  baseName: 'Tape amicale',
});
const setup = (a: BattleCardInput[], b: BattleCardInput[], seed = 7): BattleSetup => ({
  seed, venue: 'jeux', sides: [{ playerId: 'ua', name: 'A', cards: a }, { playerId: 'ub', name: 'B', cards: b }],
});
const base = (s: BattleState, side: SideId): Action => ({ kind: 'move', move: activeOf(s.sides[side]).moves[0] });

test('catalogue : chaque type a une base, trois spéciales et un ultime', () => {
  for (const t of TYPES) {
    assert.ok(MOVES[`base_${t}`], `base ${t}`);
    assert.ok(MOVES[`ult_${t}`]?.ultimate, `ultime ${t}`);
    for (const id of SPECIALS[t]) assert.equal(MOVES[id].type, t);
  }
});

test('une carte a 5 capacités et garde les noms générés par l’IA', () => {
  const { state } = createBattle(setup([card('x')], [card('y')]));
  const opts = moveOptions(state, 'a');
  assert.equal(opts.length, 5);
  assert.equal(opts[0].name, 'Tape amicale');
  assert.equal(opts[1].name, 'Signature maison');
  assert.equal(opts[4].usable, false);
  assert.equal(opts[4].reason, 'hype');
});

test('déterminisme : mêmes cartes, même seed, mêmes actions = même combat', () => {
  const s = setup([card('a1'), card('a2', 'Chill'), card('a3', 'Chaos')], [card('b1', 'Danseur'), card('b2', 'Nocturne'), card('b3', 'Charmeur')], 99);
  let { state } = createBattle(s);
  const steps: Partial<Record<SideId, Action>>[] = [];
  let i = 0;
  while (state.phase !== 'over') {
    const step: Partial<Record<SideId, Action>> = {};
    for (const id of ['a', 'b'] as SideId[]) if (state.awaiting[id]) step[id] = chooseAction(state, id, 'moyen', 5 + i++);
    steps.push(step);
    state = resolve(state, step).state;
  }
  const again = replay(s, steps);
  assert.deepEqual(again.state, state);
  assert.ok(state.winner);
});

test('resolve ne modifie pas l’état reçu et refuse les actions illégales', () => {
  const { state } = createBattle(setup([card('x')], [card('y')]));
  const frozen = JSON.stringify(state);
  resolve(state, { a: base(state, 'a'), b: base(state, 'b') });
  assert.equal(JSON.stringify(state), frozen);
  assert.throws(() => resolve(state, { a: base(state, 'a') }), BattleError);
  assert.throws(() => resolve(state, { a: { kind: 'move', move: 'ult_Ambianceur' }, b: base(state, 'b') }), BattleError);
  assert.throws(() => resolve(state, { a: { kind: 'switch', to: 2 }, b: base(state, 'b') }), BattleError);
});

test('type : super efficace fait plus mal que neutre', () => {
  const dmg = (foeType: BattleCardInput['type']) => {
    const { state } = createBattle(setup([card('x', 'Ambianceur')], [card('y', foeType)]));
    const r = resolve(state, { a: base(state, 'a'), b: { kind: 'guard' } });
    void r;
    const r2 = resolve(state, { a: base(state, 'a'), b: base(state, 'b') });
    return r2.events.find((e) => e.t === 'damage' && e.side === 'b') as { amount: number; eff: number };
  };
  const strong = dmg('Chill'); // Ambianceur bat Chill
  const neutral = dmg('Chaos');
  assert.equal(strong.eff, 1);
  assert.ok(strong.amount > neutral.amount * 1.2);
});

test('garde : réduit les dégâts, coûte 1 énergie, pas deux fois de suite', () => {
  const { state } = createBattle(setup([card('x')], [card('y', 'Chaos')]));
  const open = resolve(state, { a: base(state, 'a'), b: base(state, 'b') }).events.find((e) => e.t === 'damage' && e.side === 'b') as { amount: number };
  const r = resolve(state, { a: base(state, 'a'), b: { kind: 'guard' } });
  const hit = r.events.find((e) => e.t === 'damage' && e.side === 'b') as { amount: number; blocked: boolean };
  assert.ok(hit.blocked);
  assert.ok(hit.amount < open.amount * 0.5);
  assert.equal(legalActions(r.state, 'b').some((a) => a.kind === 'guard'), false);
});

test('ultime : disponible à 100 de hype, la consomme', () => {
  const { state } = createBattle(setup([card('x')], [card('y', 'Chaos', { hp: 900 })]));
  state.sides.a.hype = 100;
  const r = resolve(state, { a: { kind: 'move', move: 'ult_Ambianceur' }, b: base(state, 'b') });
  assert.ok(r.events.some((e) => e.t === 'move' && e.ultimate));
  assert.ok(r.state.sides.a.hype < 100);
});

test('K.O. : remplacement forcé puis victoire quand l’équipe est à terre', () => {
  let { state } = createBattle(setup([card('x', 'Ambianceur', { atk: 900, spd: 200 })], [card('y1', 'Chaos'), card('y2', 'Chaos')]));
  state = resolve(state, { a: base(state, 'a'), b: base(state, 'b') }).state;
  assert.equal(state.phase, 'replace');
  assert.deepEqual(state.awaiting, { a: false, b: true });
  assert.deepEqual(legalActions(state, 'b'), [{ kind: 'switch', to: 1 }]);
  state = resolve(state, { b: { kind: 'switch', to: 1 } }).state;
  assert.equal(state.phase, 'choose');
  state = resolve(state, { a: base(state, 'a'), b: base(state, 'b') }).state;
  assert.equal(state.phase, 'over');
  assert.equal(state.winner, 'a');
});

test('abandon', () => {
  const { state } = createBattle(setup([card('x')], [card('y')]));
  const r = resolve(state, { b: { kind: 'forfeit' } });
  assert.equal(r.state.winner, 'a');
  assert.equal(r.state.endReason, 'forfeit');
});

test('200 combats au hasard : toujours une fin, invariants tenus, la vue rejouée colle à l’état officiel', () => {
  const rand = rng(2026);
  for (let n = 0; n < 200; n++) {
    const mk = (p: string) => [0, 1, 2].map((k) => ({
      ...card(`${p}${n}${k}`, TYPES[Math.floor(rand() * TYPES.length)], { hp: 120 + Math.floor(rand() * 200), atk: 30 + rand() * 70, def: 30 + rand() * 70, spd: 30 + rand() * 70 }),
      signature: { name: 's', kind: (['frappe', 'zone', 'soin', 'boost', 'bouclier', 'drain', 'etourdir'] as const)[Math.floor(rand() * 7)] },
    }));
    const first = createBattle({ seed: n + 1, sides: [{ playerId: 'a', name: 'A', cards: mk('a') }, { playerId: 'b', name: 'B', cards: mk('b') }] });
    let state = first.state;
    let steps = 0;
    while (state.phase !== 'over') {
      assert.ok(steps++ < 200, 'le combat doit se terminer');
      const step: Partial<Record<SideId, Action>> = {};
      for (const id of ['a', 'b'] as SideId[]) {
        if (!state.awaiting[id]) continue;
        const legal = legalActions(state, id);
        assert.ok(legal.length > 0, 'toujours au moins une action');
        step[id] = legal[Math.floor(rand() * legal.length)];
      }
      const r = resolve(state, step);
      const view: BattleState = structuredClone(state);
      for (const e of r.events) applyEvent(view, e);
      for (const id of ['a', 'b'] as SideId[]) {
        const official = r.state.sides[id];
        assert.equal(view.sides[id].active, official.active);
        assert.equal(view.sides[id].hype, official.hype);
        assert.equal(view.sides[id].energy, official.energy);
        assert.ok(official.hype >= 0 && official.hype <= RULES.hypeMax);
        assert.ok(official.energy >= 0 && official.energy <= RULES.maxEnergy);
        official.team.forEach((f, i) => {
          assert.ok(f.hp >= 0 && f.hp <= f.maxHp);
          assert.equal(f.fainted, f.hp === 0);
          assert.equal(view.sides[id].team[i].hp, f.hp);
          assert.deepEqual(view.sides[id].team[i].mods, f.mods);
          assert.deepEqual(view.sides[id].team[i].statuses.map((s) => s.id).sort(), f.statuses.map((s) => s.id).sort());
        });
      }
      state = r.state;
    }
    assert.ok(state.turn <= RULES.maxTurns);
    assert.ok(state.winner);
  }
});
