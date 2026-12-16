import { typeMultiplier } from '../../lib/game';
import { GUARD_COST, MOVES, SIGNATURES, SPECIALS } from './data/moves';
import { PASSIVES, SYNERGIES } from './data/passives';
import { STATUSES } from './data/statuses';
import { VENUES, VENUE_IDS } from './data/venues';
import { hashString, nextRandom } from './rng';
import type {
  Action,
  BattleCardInput,
  BattleEvent,
  BattleSetup,
  BattleState,
  DamageSource,
  Fighter,
  MoveDef,
  Side,
  SideId,
  StatKey,
  StatusId,
  StepResult,
} from './types';

export const RULES = {
  teamSize: 3,
  maxEnergy: 10,
  startEnergy: 3,
  energyPerTurn: 2,
  hypeMax: 100,
  hypePerTurn: 5,
  ultimateHype: 100,
  suddenDeathTurn: 20,
  suddenDeathPct: 5,
  maxTurns: 40,
  guardMult: 0.3,
  critChance: 0.06,
  critMult: 1.5,
  venueBoost: 1.15,
  lastStandBoost: 1.15,
  damageScale: 1.45,
  charmMult: 0.5,
} as const;

export class BattleError extends Error {}

const other = (id: SideId): SideId => (id === 'a' ? 'b' : 'a');
const SIDES: SideId[] = ['a', 'b'];
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const stageMult = (n: number) => (n >= 0 ? 1 + 0.25 * n : 1 / (1 + 0.25 * -n));

export const activeOf = (side: Side): Fighter => side.team[side.active];
export const hasStatus = (f: Fighter, id: StatusId) => f.statuses.some((s) => s.id === id);
export const aliveCount = (side: Side) => side.team.filter((f) => !f.fainted).length;
export const moveName = (f: Fighter, moveId: string) => f.moveNames[moveId] ?? MOVES[moveId]?.name ?? moveId;

export function effStat(f: Fighter, stat: StatKey): number {
  let v = f.stats[stat] * stageMult(f.mods[stat]);
  if (stat === 'atk' && hasStatus(f, 'bourre')) v *= 1.3;
  return Math.max(1, v);
}

export function ultimateThreshold(state: BattleState): number {
  return state.venue === 'rooftop' ? 80 : RULES.ultimateHype;
}

// ---------------------------------------------------------------------------
// Création

function buildFighter(card: BattleCardInput, slot: number): Fighter {
  const pool = SPECIALS[card.type] ?? SPECIALS.Ambianceur;
  const skip = hashString(card.id) % 3;
  const specials = pool.filter((_, i) => i !== skip);
  const base = `base_${card.type}`;
  const sig = SIGNATURES[card.signature?.kind ?? 'frappe'] ?? 'sig_frappe';
  const ult = `ult_${card.type}`;
  const moveNames: Record<string, string> = {};
  if (card.baseName) moveNames[base] = card.baseName;
  if (card.signature?.name) moveNames[sig] = card.signature.name;
  const hp = Math.max(1, Math.round(card.stats.hp));
  return {
    slot,
    cardId: card.id,
    name: card.name,
    imageUrl: card.imageUrl,
    type: card.type,
    rarity: card.rarity,
    holo: !!card.holo,
    level: card.level ?? 1,
    maxHp: hp,
    hp,
    stats: {
      atk: Math.max(1, Math.round(card.stats.atk)),
      def: Math.max(1, Math.round(card.stats.def)),
      spd: Math.max(1, Math.round(card.stats.spd)),
    },
    mods: { atk: 0, def: 0, spd: 0 },
    statuses: [],
    moves: [base, sig, ...specials, ult],
    moveNames,
    cooldowns: {},
    fainted: false,
    guardedLastTurn: false,
    stunImmune: 0,
  };
}

export function createBattle(setup: BattleSetup): StepResult {
  const events: BattleEvent[] = [];
  const holder = { rng: setup.seed >>> 0 || 1 };
  const venue = setup.venue ?? VENUE_IDS[Math.floor(nextRandom(holder) * VENUE_IDS.length)];
  events.push({ t: 'start', venue });

  const mkSide = (id: SideId, input: BattleSetup['sides'][number]): Side => {
    const cards = input.cards.slice(0, RULES.teamSize);
    if (!cards.length) throw new BattleError('Une équipe doit avoir au moins une carte.');
    const team = cards.map(buildFighter);
    const side: Side = {
      id,
      playerId: input.playerId,
      name: input.name,
      team,
      active: 0,
      hype: venue === 'brunch' ? 30 : 0,
      energy: venue === 'brunch' ? 1 : RULES.startEnergy,
      synergies: [],
    };
    const byType = new Map<string, Fighter[]>();
    for (const f of team) byType.set(f.type, [...(byType.get(f.type) ?? []), f]);
    const add = (key: string) => {
      side.synergies.push(key);
      events.push({ t: 'synergy', side: id, id: key, text: `${SYNERGIES[key].name} : ${SYNERGIES[key].desc}` });
    };
    for (const group of byType.values()) {
      if (group.length >= 2) {
        for (const f of group) {
          f.maxHp = Math.round(f.maxHp * 1.1);
          f.hp = f.maxHp;
        }
        if (group.length >= 3) {
          side.hype += 25;
          add('clan');
        } else add('duo');
      }
    }
    if (team.length >= 3 && byType.size === team.length) {
      side.energy += 1;
      add('heteroclite');
    }
    const parties = cards.map((c) => c.partyId).filter(Boolean);
    if (new Set(parties).size < parties.length) {
      side.hype += 10;
      add('potes');
    }
    return side;
  };

  const state: BattleState = {
    v: 1,
    seed: setup.seed,
    rng: holder.rng,
    venue,
    turn: 1,
    phase: 'choose',
    sides: { a: mkSide('a', setup.sides[0]), b: mkSide('b', setup.sides[1]) },
    awaiting: { a: true, b: true },
    suddenDeath: 0,
    winner: null,
    endReason: null,
  };
  for (const id of SIDES) onEnter(state, events, id);
  events.push({ t: 'turn', n: 1 });
  return { state, events };
}

// ---------------------------------------------------------------------------
// Actions légales

export interface MoveOption {
  id: string;
  def: MoveDef;
  name: string;
  usable: boolean;
  /** Pourquoi la capacité est grisée. */
  reason?: 'energie' | 'recharge' | 'hype' | 'chauffe';
  cooldown: number;
}

export function moveOptions(state: BattleState, sideId: SideId): MoveOption[] {
  const side = state.sides[sideId];
  const f = activeOf(side);
  const taunted = hasStatus(f, 'chauffe');
  return f.moves.map((id) => {
    const def = MOVES[id];
    const cooldown = f.cooldowns[id] ?? 0;
    let reason: MoveOption['reason'];
    if (def.ultimate && side.hype < ultimateThreshold(state)) reason = 'hype';
    else if (cooldown > 0) reason = 'recharge';
    else if (def.cost > side.energy) reason = 'energie';
    else if (taunted && def.category === 'soutien') reason = 'chauffe';
    return { id, def, name: moveName(f, id), usable: !reason, reason, cooldown };
  });
}

export function canGuard(state: BattleState, sideId: SideId): boolean {
  const side = state.sides[sideId];
  const f = activeOf(side);
  return !f.guardedLastTurn && !hasStatus(f, 'chauffe') && side.energy >= GUARD_COST;
}

export function switchTargets(state: BattleState, sideId: SideId): number[] {
  const side = state.sides[sideId];
  if (state.phase === 'choose' && hasStatus(activeOf(side), 'ghoste')) return [];
  return side.team.filter((f) => !f.fainted && f.slot !== side.active).map((f) => f.slot);
}

export function legalActions(state: BattleState, sideId: SideId): Action[] {
  if (state.phase === 'over' || !state.awaiting[sideId]) return [];
  const switches: Action[] = switchTargets(state, sideId).map((to) => ({ kind: 'switch', to }));
  if (state.phase === 'replace') return switches;
  const moves: Action[] = moveOptions(state, sideId)
    .filter((m) => m.usable)
    .map((m) => ({ kind: 'move', move: m.id }));
  return [...moves, ...(canGuard(state, sideId) ? [{ kind: 'guard' } as Action] : []), ...switches];
}

export function isLegal(state: BattleState, sideId: SideId, action: Action): boolean {
  if (action.kind === 'forfeit') return state.phase !== 'over';
  return legalActions(state, sideId).some(
    (a) =>
      a.kind === action.kind &&
      (a.kind !== 'move' || a.move === (action as { move: string }).move) &&
      (a.kind !== 'switch' || a.to === (action as { to: number }).to),
  );
}

// ---------------------------------------------------------------------------
// Briques de résolution

type Ctx = { s: BattleState; ev: BattleEvent[]; guarding: Record<SideId, boolean>; /** Vainqueur si la fin de soirée met tout le monde K.O. en même temps. */ tiebreak?: SideId | null };
const rand = (c: Ctx) => nextRandom(c.s);

function gainHype(c: Ctx, sideId: SideId, amount: number, f?: Fighter, raw = false) {
  const side = c.s.sides[sideId];
  let n = amount;
  if (!raw && n > 0) {
    if (f?.type === 'Ambianceur') n *= 1.3;
    if (c.s.venue === 'boite') n *= 1.5;
    if (f && hasStatus(f, 'enfeu')) n *= 2;
  }
  const next = clamp(Math.round(side.hype + n), 0, RULES.hypeMax);
  if (next !== side.hype) {
    side.hype = next;
    c.ev.push({ t: 'hype', side: sideId, value: next });
  }
}

function setEnergy(c: Ctx, sideId: SideId, value: number) {
  const side = c.s.sides[sideId];
  const next = clamp(value, 0, RULES.maxEnergy);
  if (next !== side.energy) {
    side.energy = next;
    c.ev.push({ t: 'energy', side: sideId, value: next });
  }
}

function removeStatus(c: Ctx, sideId: SideId, f: Fighter, id: StatusId, silent = false) {
  const before = f.statuses.length;
  f.statuses = f.statuses.filter((s) => s.id !== id);
  if (!silent && f.statuses.length !== before) c.ev.push({ t: 'statusEnd', side: sideId, fighter: f.slot, status: id });
}

function addStatus(c: Ctx, sideId: SideId, f: Fighter, id: StatusId, turns: number, value?: number) {
  if (f.fainted) return;
  if (id === 'pls' && (f.stunImmune > 0 || hasStatus(f, 'pls'))) {
    c.ev.push({ t: 'text', text: `${f.name} tient bon : pas de PLS cette fois.` });
    return;
  }
  if (id === 'endormi' && hasStatus(f, 'endormi')) return;
  const t = turns + (c.s.venue === 'after' ? 1 : 0);
  const existing = f.statuses.find((s) => s.id === id);
  if (existing) {
    existing.turns = Math.max(existing.turns, t);
    if (value !== undefined) existing.value = value;
    existing.fresh = true;
  } else f.statuses.push({ id, turns: t, value, fresh: true });
  c.ev.push({ t: 'status', side: sideId, fighter: f.slot, status: id, turns: t });
}

function applyMod(c: Ctx, sideId: SideId, f: Fighter, stat: StatKey, stages: number) {
  if (f.fainted) return;
  const next = clamp(f.mods[stat] + stages, -3, 3);
  const delta = next - f.mods[stat];
  if (!delta) return;
  f.mods[stat] = next;
  c.ev.push({ t: 'mod', side: sideId, fighter: f.slot, stat, stages: delta });
}

function heal(c: Ctx, sideId: SideId, f: Fighter, amount: number) {
  if (f.fainted) return;
  const n = Math.min(f.maxHp - f.hp, Math.round(amount));
  if (n <= 0) return;
  f.hp += n;
  c.ev.push({ t: 'heal', side: sideId, fighter: f.slot, amount: n, hp: f.hp });
}

interface DamageOpts {
  source: DamageSource;
  eff?: -1 | 0 | 1;
  crit?: boolean;
  guarded?: boolean;
  pierce?: boolean;
}

/** Applique des dégâts et renvoie les PV réellement perdus. */
function applyDamage(c: Ctx, sideId: SideId, f: Fighter, raw: number, o: DamageOpts): number {
  if (f.fainted) return 0;
  let amount = Math.max(1, Math.round(raw));
  let blocked = false;
  if (o.guarded && !o.pierce) {
    amount = Math.max(1, Math.round(amount * RULES.guardMult));
    blocked = true;
  }
  const shield = f.statuses.find((s) => s.id === 'videur');
  if (shield && !o.pierce && o.source === 'move') {
    const absorbed = Math.min(shield.value ?? 0, amount);
    shield.value = (shield.value ?? 0) - absorbed;
    amount -= absorbed;
    blocked = true;
    if ((shield.value ?? 0) <= 0) removeStatus(c, sideId, f, 'videur');
  }
  f.hp = Math.max(0, f.hp - amount);
  c.ev.push({
    t: 'damage',
    side: sideId,
    fighter: f.slot,
    amount,
    hp: f.hp,
    eff: o.eff ?? 0,
    crit: !!o.crit,
    blocked,
    source: o.source,
  });
  if (o.source === 'move' && amount > 0 && hasStatus(f, 'endormi')) removeStatus(c, sideId, f, 'endormi');
  if (f.hp <= 0) {
    f.fainted = true;
    f.statuses = [];
    f.mods = { atk: 0, def: 0, spd: 0 };
    c.ev.push({ t: 'faint', side: sideId, fighter: f.slot });
  }
  return amount;
}

function onEnter(s: BattleState, ev: BattleEvent[], sideId: SideId) {
  const f = activeOf(s.sides[sideId]);
  if (f.type === 'Danseur' && f.mods.spd < 3) {
    f.mods.spd += 1;
    ev.push({ t: 'passive', side: sideId, fighter: f.slot, id: PASSIVES.Danseur.id, text: `${PASSIVES.Danseur.name} : ${f.name} gagne en vitesse.` });
    ev.push({ t: 'mod', side: sideId, fighter: f.slot, stat: 'spd', stages: 1 });
  }
}

function doSwitch(c: Ctx, sideId: SideId, to: number, forced: boolean) {
  const side = c.s.sides[sideId];
  const leaving = activeOf(side);
  const from = side.active;
  if (!leaving.fainted) {
    leaving.mods = { atk: 0, def: 0, spd: 0 };
    leaving.statuses = leaving.statuses.filter((st) => !STATUSES[st.id].volatile);
  }
  leaving.guardedLastTurn = false;
  side.active = to;
  c.ev.push({ t: 'switch', side: sideId, from, to, forced });
  onEnter(c.s, c.ev, sideId);
}

function moveDamage(c: Ctx, f: Fighter, sideId: SideId, t: Fighter, move: MoveDef, power: number) {
  const s = c.s;
  const A = effStat(f, move.scale ?? 'atk');
  const D = effStat(t, 'def');
  let dmg = ((A * A) / (A + D)) * (power / 50) * RULES.damageScale;
  const tm = typeMultiplier(f.type, t.type);
  const eff: -1 | 0 | 1 = tm > 1 ? 1 : tm < 1 ? -1 : 0;
  dmg *= tm;
  if (VENUES[s.venue].boosts.includes(f.type)) dmg *= RULES.venueBoost;
  let crit = false;
  if (t.type !== 'Stratège' && s.venue !== 'jeux') {
    crit = rand(c) < RULES.critChance + (hasStatus(f, 'enfeu') ? 0.2 : 0);
    if (crit) dmg *= RULES.critMult;
  }
  dmg *= f.type === 'Chaos' ? 0.7 + rand(c) * 0.7 : 0.9 + rand(c) * 0.1;
  if (hasStatus(f, 'charme')) dmg *= RULES.charmMult;
  if (hasStatus(t, 'affiche')) dmg *= 1.25;
  if (t.type === 'Chill') dmg *= 0.88;
  if (f.type === 'Nocturne') dmg *= 1 + Math.min(0.3, 0.03 * (s.turn - 1));
  const mine = s.sides[sideId];
  if (mine.team.length > 1 && aliveCount(mine) === 1) dmg *= RULES.lastStandBoost;
  for (const e of move.effects) {
    if (e.k === 'execute' && t.hp / t.maxHp < e.below / 100) dmg *= e.mult;
    if (e.k === 'punish' && t.statuses.some((st) => STATUSES[st.id].negative)) dmg *= e.mult;
    if (e.k === 'desperate' && f.hp / f.maxHp < 0.5) dmg *= e.mult;
  }
  return { dmg, eff, crit };
}

function performMove(c: Ctx, sideId: SideId, moveId: string) {
  const s = c.s;
  const side = s.sides[sideId];
  const foeId = other(sideId);
  const foe = s.sides[foeId];
  const f = activeOf(side);
  if (f.fainted) return;

  if (hasStatus(f, 'endormi')) {
    c.ev.push({ t: 'cant', side: sideId, fighter: f.slot, reason: 'endormi' });
    return;
  }
  if (hasStatus(f, 'pls')) {
    c.ev.push({ t: 'cant', side: sideId, fighter: f.slot, reason: 'pls' });
    removeStatus(c, sideId, f, 'pls');
    f.stunImmune = 2;
    return;
  }
  if (hasStatus(f, 'bourre') && rand(c) < 0.2) {
    c.ev.push({ t: 'cant', side: sideId, fighter: f.slot, reason: 'bourre' });
    applyDamage(c, sideId, f, f.maxHp * 0.08, { source: 'self' });
    return;
  }

  const move = MOVES[moveId];
  if (move.cost) setEnergy(c, sideId, side.energy - move.cost);
  if (move.ultimate) gainHype(c, sideId, -RULES.hypeMax, undefined, true);
  if (move.cooldown) f.cooldowns[moveId] = move.cooldown + 1;
  c.ev.push({ t: 'move', side: sideId, fighter: f.slot, move: moveId, name: moveName(f, moveId), ultimate: !!move.ultimate });

  const t = activeOf(foe);
  const pierce = move.effects.some((e) => e.k === 'pierce');
  const targetsFoe =
    move.category === 'frappe' || move.effects.some((e) => 'on' in e && e.on === 'foe') || move.effects.some((e) => e.k === 'forceSwitch');

  if (targetsFoe) {
    if (t.fainted) {
      c.ev.push({ t: 'text', text: `${f.name} n'a plus personne en face.` });
      return;
    }
    if (move.accuracy <= 100 && f.type !== 'Stratège') {
      const acc = move.accuracy - (s.venue === 'boite' ? 10 : 0) - (hasStatus(f, 'bourre') ? 25 : 0);
      if (rand(c) * 100 >= acc) {
        c.ev.push({ t: 'miss', side: sideId, fighter: f.slot, reason: 'rate' });
        return;
      }
    }
    if (hasStatus(t, 'insaisissable') && !pierce) {
      removeStatus(c, foeId, t, 'insaisissable');
      c.ev.push({ t: 'miss', side: sideId, fighter: f.slot, reason: 'esquive' });
      return;
    }
  }

  const guarded = c.guarding[foeId] && !pierce;
  let dealt = 0;

  const hit = (power: number) => {
    if (t.fainted) return;
    const { dmg, eff, crit } = moveDamage(c, f, sideId, t, move, power);
    const before = t.maxHp;
    const n = applyDamage(c, foeId, t, dmg, { source: 'move', eff, crit, guarded: c.guarding[foeId], pierce });
    dealt += n;
    if (f.type === 'Charmeur' && n > 0) heal(c, sideId, f, n * 0.12);
    gainHype(c, sideId, (n / before) * 40 + (eff > 0 ? 6 : 0) + (crit ? 8 : 0) + (t.fainted ? 20 : 0), f);
    if (!t.fainted) gainHype(c, foeId, (n / before) * 25, t);
  };

  if (move.category === 'frappe' && move.power > 0) {
    const multi = move.effects.find((e) => e.k === 'multiHit') as { min: number; max: number } | undefined;
    const hits = multi ? multi.min + Math.floor(rand(c) * (multi.max - multi.min + 1)) : 1;
    for (let i = 0; i < hits; i++) hit(move.power);
  }

  for (const e of move.effects) {
    if (f.fainted) break;
    switch (e.k) {
      case 'status': {
        if (e.on === 'foe') {
          if (guarded || t.fainted) break;
          const chance = e.chance + (f.type === 'Charmeur' ? 20 : 0);
          if (chance < 100 && rand(c) * 100 >= chance) break;
          addStatus(c, foeId, t, e.status, e.turns);
        } else addStatus(c, sideId, f, e.status, e.turns);
        break;
      }
      case 'mod': {
        if (e.on === 'foe') {
          if (guarded || t.fainted) break;
          if (e.chance !== undefined && rand(c) * 100 >= e.chance) break;
          applyMod(c, foeId, t, e.stat, e.stages);
        } else applyMod(c, sideId, f, e.stat, e.stages);
        break;
      }
      case 'heal':
        heal(c, sideId, f, (f.maxHp * e.pct) / 100);
        break;
      case 'teamHeal':
        for (const ally of side.team) if (ally !== f) heal(c, sideId, ally, (ally.maxHp * e.pct) / 100);
        break;
      case 'drain':
        if (dealt > 0) heal(c, sideId, f, (dealt * e.pct) / 100);
        break;
      case 'recoil':
        applyDamage(c, sideId, f, (f.maxHp * e.pct) / 100, { source: 'recoil' });
        break;
      case 'hype':
        gainHype(c, sideId, e.amount, f);
        break;
      case 'stealHype': {
        if (guarded) break;
        const n = Math.min(foe.hype, e.amount);
        if (n > 0) {
          gainHype(c, foeId, -n, undefined, true);
          gainHype(c, sideId, n, undefined, true);
        }
        break;
      }
      case 'energy':
        if (e.on === 'self') setEnergy(c, sideId, side.energy + e.amount);
        else if (!guarded) setEnergy(c, foeId, foe.energy + e.amount);
        break;
      case 'shield':
        addStatus(c, sideId, f, 'videur', e.turns, Math.round((f.maxHp * e.pct) / 100));
        break;
      case 'cleanse':
        for (const st of [...f.statuses]) if (STATUSES[st.id].negative) removeStatus(c, sideId, f, st.id);
        for (const k of ['atk', 'def', 'spd'] as StatKey[]) if (f.mods[k] < 0) applyMod(c, sideId, f, k, -f.mods[k]);
        break;
      case 'forceSwitch': {
        if (guarded || t.fainted) break;
        const bench = foe.team.filter((x) => !x.fainted && x.slot !== foe.active);
        if (bench.length) doSwitch(c, foeId, bench[Math.floor(rand(c) * bench.length)].slot, true);
        break;
      }
      case 'splash':
        for (const b of foe.team) {
          if (b.fainted || b.slot === foe.active) continue;
          const n = Math.min(b.hp - 1, Math.round((b.maxHp * e.pct) / 100));
          if (n <= 0) continue;
          b.hp -= n;
          c.ev.push({ t: 'damage', side: foeId, fighter: b.slot, amount: n, hp: b.hp, eff: 0, crit: false, blocked: false, source: 'move' });
        }
        break;
      case 'roulette': {
        const roll = Math.floor(rand(c) * 6);
        const say = (text: string) => c.ev.push({ t: 'text', text });
        if (roll === 0) {
          say('Roulette : JACKPOT !');
          hit(125);
        } else if (roll === 1) {
          say('Roulette : tout le monde par terre !');
          if (!guarded) addStatus(c, foeId, t, 'pls', 1);
        } else if (roll === 2) {
          say('Roulette : hold-up sur la hype !');
          const n = guarded ? 0 : Math.min(foe.hype, 25);
          gainHype(c, foeId, -n, undefined, true);
          gainHype(c, sideId, Math.max(n, 10), undefined, true);
        } else if (roll === 3) {
          say('Roulette : second souffle !');
          heal(c, sideId, f, f.maxHp * 0.3);
        } else if (roll === 4) {
          say('Roulette : retour de bâton…');
          applyDamage(c, sideId, f, f.maxHp * 0.12, { source: 'self' });
        } else {
          say('Roulette : tournée générale !');
          addStatus(c, sideId, f, 'bourre', 3);
          if (!guarded) addStatus(c, foeId, t, 'bourre', 3);
        }
        break;
      }
      default:
        break;
    }
  }
}

function endOfTurn(c: Ctx) {
  const s = c.s;
  for (const id of SIDES) {
    const side = s.sides[id];
    const f = activeOf(side);
    if (!f.fainted) {
      if (hasStatus(f, 'seum')) applyDamage(c, id, f, f.maxHp * 0.08, { source: 'status' });
      if (!f.fainted) {
        let pct = 0;
        if (hasStatus(f, 'hydrate')) pct += 8;
        if (f.type === 'Gourmand') pct += 6;
        if (s.venue === 'kebab') pct += 4;
        if (pct) heal(c, id, f, (f.maxHp * pct) / 100);
      }
    }
    for (const m of side.team) {
      for (const k of Object.keys(m.cooldowns)) {
        m.cooldowns[k] -= 1;
        if (m.cooldowns[k] <= 0) delete m.cooldowns[k];
      }
      if (m.stunImmune > 0) m.stunImmune -= 1;
      m.guardedLastTurn = m === f && c.guarding[id];
      for (const st of [...m.statuses]) {
        if (st.id === 'pls') continue;
        if (st.fresh) {
          st.fresh = false;
          continue;
        }
        st.turns -= 1;
        if (st.turns <= 0) removeStatus(c, id, m, st.id);
      }
    }
    const bonus = (s.venue === 'festival' ? 1 : 0) + (!f.fainted && f.type === 'Stratège' ? 1 : 0);
    setEnergy(c, id, side.energy + RULES.energyPerTurn + bonus);
    gainHype(c, id, RULES.hypePerTurn, undefined, true);
  }
  const sdStart = RULES.suddenDeathTurn - (s.venue === 'appart' ? 4 : 0);
  if (s.turn >= sdStart) {
    s.suddenDeath = s.turn - sdStart + 1;
    c.ev.push({ t: 'suddenDeath', level: s.suddenDeath });
    const before = { a: hpShare(s.sides.a), b: hpShare(s.sides.b) };
    c.tiebreak = Math.abs(before.a - before.b) < 1e-9 ? null : before.a > before.b ? 'a' : 'b';
    for (const id of SIDES) {
      const f = activeOf(s.sides[id]);
      applyDamage(c, id, f, (f.maxHp * RULES.suddenDeathPct * s.suddenDeath) / 100, { source: 'fin' });
    }
  }
}

function finish(c: Ctx, winner: SideId | 'draw', reason: 'ko' | 'forfeit' | 'timeout') {
  c.s.phase = 'over';
  c.s.winner = winner;
  c.s.endReason = reason;
  c.s.awaiting = { a: false, b: false };
  c.ev.push({ t: 'end', winner, reason });
}

const hpShare = (side: Side) => side.team.reduce((sum, f) => sum + f.hp / f.maxHp, 0);

/** Après un tour ou un remplacement : fin du combat, remplacement forcé ou tour suivant. */
function advance(c: Ctx) {
  const s = c.s;
  const dead = { a: aliveCount(s.sides.a) === 0, b: aliveCount(s.sides.b) === 0 };
  if (dead.a || dead.b) return finish(c, dead.a && dead.b ? (c.tiebreak ?? 'draw') : dead.a ? 'b' : 'a', 'ko');
  const need = { a: activeOf(s.sides.a).fainted, b: activeOf(s.sides.b).fainted };
  if (need.a || need.b) {
    s.phase = 'replace';
    s.awaiting = need;
    return;
  }
  if (s.turn >= RULES.maxTurns) {
    const a = hpShare(s.sides.a);
    const b = hpShare(s.sides.b);
    return finish(c, Math.abs(a - b) < 1e-9 ? 'draw' : a > b ? 'a' : 'b', 'timeout');
  }
  s.turn += 1;
  s.phase = 'choose';
  s.awaiting = { a: true, b: true };
  c.ev.push({ t: 'turn', n: s.turn });
}

// ---------------------------------------------------------------------------
// Résolution d'un pas

/**
 * Fait avancer le combat d'un pas. Fonction pure : l'état d'entrée n'est pas modifié.
 * `actions` doit contenir une action légale pour chaque camp attendu (`state.awaiting`).
 */
export function resolve(state: BattleState, actions: Partial<Record<SideId, Action>>): StepResult {
  if (state.phase === 'over') throw new BattleError('Le combat est terminé.');
  const s: BattleState = structuredClone(state);
  const c: Ctx = { s, ev: [], guarding: { a: false, b: false } };

  const quit = SIDES.filter((id) => actions[id]?.kind === 'forfeit');
  if (quit.length) {
    finish(c, quit.length === 2 ? 'draw' : other(quit[0]), 'forfeit');
    return { state: s, events: c.ev };
  }
  for (const id of SIDES) {
    if (!s.awaiting[id]) continue;
    const a = actions[id];
    if (!a) throw new BattleError(`Action manquante pour le camp ${id}.`);
    if (!isLegal(s, id, a)) throw new BattleError(`Action illégale pour le camp ${id}.`);
  }

  if (s.phase === 'replace') {
    for (const id of SIDES) {
      const a = actions[id];
      if (s.awaiting[id] && a?.kind === 'switch') doSwitch(c, id, a.to, false);
    }
    advance(c);
    return { state: s, events: c.ev };
  }

  const speedOrder = (ids: SideId[]) =>
    ids
      .map((id) => ({ id, spd: effStat(activeOf(s.sides[id]), 'spd'), tie: rand(c) }))
      .sort((x, y) => y.spd - x.spd || y.tie - x.tie)
      .map((x) => x.id);

  // 1. Changements, du plus rapide au plus lent.
  for (const id of speedOrder(SIDES.filter((x) => actions[x]?.kind === 'switch'))) {
    doSwitch(c, id, (actions[id] as { to: number }).to, false);
  }
  // 2. Gardes.
  for (const id of SIDES) {
    if (actions[id]?.kind !== 'guard') continue;
    c.guarding[id] = true;
    setEnergy(c, id, s.sides[id].energy - GUARD_COST);
    c.ev.push({ t: 'guard', side: id, fighter: s.sides[id].active });
  }
  // 3. Capacités : priorité, puis vitesse.
  const movers = SIDES.filter((id) => actions[id]?.kind === 'move')
    .map((id) => ({
      id,
      move: (actions[id] as { move: string }).move,
      prio: MOVES[(actions[id] as { move: string }).move].priority ?? 0,
      spd: effStat(activeOf(s.sides[id]), 'spd'),
      tie: rand(c),
    }))
    .sort((x, y) => y.prio - x.prio || y.spd - x.spd || y.tie - x.tie);
  for (const m of movers) performMove(c, m.id, m.move);
  // 4. Fin de tour.
  endOfTurn(c);
  advance(c);
  return { state: s, events: c.ev };
}

/** Rejoue un combat complet à partir de sa mise en place et de la liste des pas joués. */
export function replay(setup: BattleSetup, steps: Partial<Record<SideId, Action>>[]): StepResult {
  let { state, events } = createBattle(setup);
  const all = [...events];
  for (const step of steps) {
    ({ state, events } = resolve(state, step));
    all.push(...events);
  }
  return { state, events: all };
}
