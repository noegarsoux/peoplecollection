import { STATUSES } from '../data/statuses';
import { VENUES } from '../data/venues';
import type { BattleEvent, BattleState, StatKey } from '../types';

const STAT: Record<StatKey, string> = { atk: "l'attaque", def: 'la défense', spd: 'la vitesse' };

/** Phrase du journal pour un événement, ou null s'il ne mérite pas de ligne. */
export function describeEvent(e: BattleEvent, state: BattleState): string | null {
  const who = (side: 'a' | 'b', i: number) => state.sides[side]?.team[i]?.name ?? '???';
  switch (e.t) {
    case 'start':
      return `${VENUES[e.venue].emoji} ${VENUES[e.venue].name}. ${VENUES[e.venue].rule}`;
    case 'synergy':
      return `${state.sides[e.side].name} · ${e.text}`;
    case 'turn':
      return `— Tour ${e.n} —`;
    case 'switch':
      return e.forced
        ? `${who(e.side, e.from)} est éjecté du terrain, ${who(e.side, e.to)} débarque !`
        : `${state.sides[e.side].name} envoie ${who(e.side, e.to)}.`;
    case 'guard':
      return `${who(e.side, e.fighter)} se met en garde.`;
    case 'move':
      return e.ultimate
        ? `MOMENT DE GLOIRE ! ${who(e.side, e.fighter)} déchaîne ${e.name} !`
        : `${who(e.side, e.fighter)} utilise ${e.name}.`;
    case 'miss':
      return e.reason === 'esquive' ? `Esquivé ! ${who(e.side, e.fighter)} tape dans le vide.` : `${who(e.side, e.fighter)} rate son coup.`;
    case 'cant': {
      const n = who(e.side, e.fighter);
      if (e.reason === 'endormi') return `${n} dort à poings fermés.`;
      if (e.reason === 'pls') return `${n} est en PLS et passe son tour.`;
      if (e.reason === 'bourre') return `${n} se prend les pieds dans le tapis.`;
      return `${n} ne peut pas agir.`;
    }
    case 'damage': {
      const n = who(e.side, e.fighter);
      if (e.source === 'status') return `${n} a le seum : −${e.amount} PV.`;
      if (e.source === 'recoil') return `${n} encaisse le contrecoup : −${e.amount} PV.`;
      if (e.source === 'self') return `${n} se fait mal tout seul : −${e.amount} PV.`;
      if (e.source === 'fin') return `Fin de soirée : ${n} perd ${e.amount} PV.`;
      const notes = [e.crit ? 'coup critique' : '', e.eff > 0 ? 'super efficace' : e.eff < 0 ? 'pas très efficace' : '', e.blocked ? 'en partie bloqué' : '']
        .filter(Boolean)
        .join(', ');
      return `${n} perd ${e.amount} PV${notes ? ` (${notes})` : ''}.`;
    }
    case 'heal':
      return `${who(e.side, e.fighter)} récupère ${e.amount} PV.`;
    case 'status':
      return `${who(e.side, e.fighter)} est ${STATUSES[e.status].name} ${STATUSES[e.status].emoji} (${e.turns} tour${e.turns > 1 ? 's' : ''}).`;
    case 'statusEnd':
      return `${who(e.side, e.fighter)} n'est plus ${STATUSES[e.status].name}.`;
    case 'mod':
      return `${STAT[e.stat][0].toUpperCase()}${STAT[e.stat].slice(1)} de ${who(e.side, e.fighter)} ${e.stages > 0 ? 'monte' : 'baisse'}${Math.abs(e.stages) > 1 ? ' beaucoup' : ''}.`;
    case 'hype':
      return e.value >= 100 ? `La foule scande le nom de ${state.sides[e.side].name} : Moment de gloire prêt !` : null;
    case 'energy':
      return null;
    case 'passive':
      return e.text;
    case 'faint':
      return `${who(e.side, e.fighter)} est K.O. !`;
    case 'venue':
    case 'text':
      return e.text;
    case 'suddenDeath':
      return `🚨 Fin de soirée (×${e.level}) : tout le monde trinque.`;
    case 'end':
      if (e.winner === 'draw') return 'Égalité : tout le monde au lit.';
      return `${state.sides[e.winner].name} remporte la baston${e.reason === 'forfeit' ? ' par abandon' : e.reason === 'timeout' ? ' aux points' : ''} !`;
    default:
      return null;
  }
}
