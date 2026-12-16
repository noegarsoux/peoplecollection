import { STATUSES } from './data/statuses';
import type { BattleEvent, BattleState } from './types';

/**
 * Applique un événement à un état « affiché ». L'interface part de l'état d'avant le pas,
 * rejoue les événements un par un pour animer, puis se recale sur l'état officiel.
 * Mute `view` (cloner avant).
 */
export function applyEvent(view: BattleState, e: BattleEvent): void {
  switch (e.t) {
    case 'turn':
      view.turn = e.n;
      break;
    case 'switch': {
      // Quitter le terrain remet les crans à zéro et dissipe les statuts volatils.
      const leaving = view.sides[e.side].team[e.from];
      if (!leaving.fainted) {
        leaving.mods = { atk: 0, def: 0, spd: 0 };
        leaving.statuses = leaving.statuses.filter((st) => !STATUSES[st.id].volatile);
      }
      view.sides[e.side].active = e.to;
      break;
    }
    case 'damage':
    case 'heal':
      view.sides[e.side].team[e.fighter].hp = e.hp;
      break;
    case 'faint': {
      const f = view.sides[e.side].team[e.fighter];
      f.fainted = true;
      f.hp = 0;
      f.statuses = [];
      f.mods = { atk: 0, def: 0, spd: 0 };
      break;
    }
    case 'status': {
      const f = view.sides[e.side].team[e.fighter];
      const st = f.statuses.find((s) => s.id === e.status);
      if (st) st.turns = e.turns;
      else f.statuses.push({ id: e.status, turns: e.turns });
      break;
    }
    case 'statusEnd': {
      const f = view.sides[e.side].team[e.fighter];
      f.statuses = f.statuses.filter((s) => s.id !== e.status);
      break;
    }
    case 'mod': {
      const f = view.sides[e.side].team[e.fighter];
      f.mods[e.stat] = Math.max(-3, Math.min(3, f.mods[e.stat] + e.stages));
      break;
    }
    case 'hype':
      view.sides[e.side].hype = e.value;
      break;
    case 'energy':
      view.sides[e.side].energy = e.value;
      break;
    case 'suddenDeath':
      view.suddenDeath = e.level;
      break;
    case 'end':
      view.phase = 'over';
      view.winner = e.winner;
      view.endReason = e.reason;
      break;
    default:
      break;
  }
}
