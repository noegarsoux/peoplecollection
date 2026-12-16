/**
 * Baston — le système de combat de People Collection.
 *
 * Tout ce module est du TypeScript pur, sans dépendance : il tourne à
 * l'identique sur le serveur (autorité), dans le navigateur (combat local
 * contre l'IA, prédiction) et dans les tests. Un combat est entièrement
 * déterminé par (cartes, lieu, seed, liste d'actions) : on peut donc le
 * rejouer, le vérifier et le partager.
 */

import type { AbilityKind, CardType, RarityId } from '../../lib/game';

/** Les types du combat sont ceux des cartes (lib/game.ts), roue de faiblesses comprise. */
export type BattleType = CardType;
export type Rarity = RarityId;

export type StatKey = 'atk' | 'def' | 'spd';

/** Ce que le reste de l'app fournit au moteur pour une carte. Voir adapter.ts. */
export interface BattleCardInput {
  id: string;
  name: string;
  imageUrl?: string;
  type: BattleType;
  rarity: Rarity;
  holo?: boolean;
  level?: number;
  /** Stats de combat déjà mises à l'échelle (niveau, holo). `hp` = PV max. */
  stats: { hp: number; atk: number; def: number; spd: number };
  /** Nom de l'attaque de base générée par l'IA. */
  baseName?: string;
  /** Capacité signature générée par l'IA : son nom et son genre choisissent la capacité du moteur. */
  signature?: { name: string; kind: AbilityKind };
  /** Identifiant de la soirée de capture : deux cartes de la même soirée sont « potes ». */
  partyId?: string;
}

export type StatusId =
  | 'bourre'
  | 'endormi'
  | 'pls'
  | 'seum'
  | 'charme'
  | 'chauffe'
  | 'enfeu'
  | 'videur'
  | 'ghoste'
  | 'insaisissable'
  | 'affiche'
  | 'hydrate';

export interface StatusInstance {
  id: StatusId;
  /** Tours restants. */
  turns: number;
  /** Valeur associée (points de bouclier pour « videur »). */
  value?: number;
  /** Posé pendant ce tour : ne décompte pas à la fin de ce même tour. */
  fresh?: boolean;
}

export type MoveCategory = 'frappe' | 'soutien';

export type Effect =
  | { k: 'status'; status: StatusId; on: 'foe' | 'self'; chance: number; turns: number }
  | { k: 'mod'; stat: StatKey; stages: number; on: 'foe' | 'self'; chance?: number }
  | { k: 'heal'; pct: number }
  | { k: 'teamHeal'; pct: number }
  | { k: 'drain'; pct: number }
  | { k: 'recoil'; pct: number }
  | { k: 'hype'; amount: number }
  | { k: 'stealHype'; amount: number }
  | { k: 'energy'; amount: number; on: 'foe' | 'self' }
  | { k: 'shield'; pct: number; turns: number }
  | { k: 'cleanse' }
  | { k: 'forceSwitch' }
  | { k: 'multiHit'; min: number; max: number }
  /** Dégâts multipliés si la cible est sous le seuil de PV. */
  | { k: 'execute'; below: number; mult: number }
  /** Dégâts multipliés si la cible a un statut négatif. */
  | { k: 'punish'; mult: number }
  /** Puissance qui grimpe quand le lanceur est mal en point. */
  | { k: 'desperate'; mult: number }
  /** Ignore les boucliers et la garde. */
  | { k: 'pierce' }
  /** Éclabousse le banc adverse (en % de leurs PV max, jamais mortel). */
  | { k: 'splash'; pct: number }
  /** Effet aléatoire (type Chaos). */
  | { k: 'roulette' };

export interface MoveDef {
  id: string;
  name: string;
  /** Type auquel la capacité appartient (null = toutes les cartes). */
  type: BattleType | null;
  category: MoveCategory;
  /** Stat du lanceur utilisée pour les dégâts (atk par défaut). */
  scale?: StatKey;
  /** 0 pour une capacité sans dégâts. */
  power: number;
  /** 0–100. 101 = ne rate jamais. */
  accuracy: number;
  /** Coût en énergie. */
  cost: number;
  priority?: number;
  /** Tours d'attente après usage. */
  cooldown?: number;
  /** Moment de gloire : demande 100 de hype. */
  ultimate?: boolean;
  slot: 'base' | 'signature' | 'special' | 'ultime';
  effects: Effect[];
  desc: string;
}

export interface Fighter {
  /** Index dans l'équipe. */
  slot: number;
  cardId: string;
  name: string;
  imageUrl?: string;
  type: BattleType;
  rarity: Rarity;
  holo: boolean;
  level: number;
  maxHp: number;
  hp: number;
  stats: Record<StatKey, number>;
  /** Crans de modification, de -3 à +3. */
  mods: Record<StatKey, number>;
  statuses: StatusInstance[];
  /** Capacités : ids de MoveDef. */
  moves: string[];
  /** Noms personnalisés (issus de la carte) par id de capacité. */
  moveNames: Record<string, string>;
  cooldowns: Record<string, number>;
  fainted: boolean;
  /** A utilisé la garde au tour précédent. */
  guardedLastTurn: boolean;
  /** Tours d'immunité à la PLS restants (après s'en être relevé). */
  stunImmune: number;
}

export type SideId = 'a' | 'b';

export interface Side {
  id: SideId;
  playerId: string;
  name: string;
  team: Fighter[];
  active: number;
  /** 0–100. À 100, le Moment de gloire du combattant actif est disponible. */
  hype: number;
  /** 0–10. */
  energy: number;
  synergies: string[];
}

export type Action =
  | { kind: 'move'; move: string }
  | { kind: 'guard' }
  | { kind: 'switch'; to: number }
  | { kind: 'forfeit' };

export type VenueId =
  | 'appart'
  | 'boite'
  | 'jeux'
  | 'kebab'
  | 'rooftop'
  | 'after'
  | 'festival'
  | 'brunch';

export type Phase = 'choose' | 'replace' | 'over';

export interface BattleState {
  v: 1;
  seed: number;
  /** État interne du générateur aléatoire. */
  rng: number;
  venue: VenueId;
  turn: number;
  phase: Phase;
  sides: Record<SideId, Side>;
  /** Qui doit jouer maintenant. */
  awaiting: Record<SideId, boolean>;
  suddenDeath: number;
  winner: SideId | 'draw' | null;
  endReason: 'ko' | 'forfeit' | 'timeout' | null;
}

export type DamageSource = 'move' | 'status' | 'recoil' | 'venue' | 'self' | 'fin';

export type BattleEvent =
  | { t: 'start'; venue: VenueId }
  | { t: 'synergy'; side: SideId; id: string; text: string }
  | { t: 'turn'; n: number }
  | { t: 'switch'; side: SideId; from: number; to: number; forced: boolean }
  | { t: 'guard'; side: SideId; fighter: number }
  | { t: 'move'; side: SideId; fighter: number; move: string; name: string; ultimate: boolean }
  | { t: 'miss'; side: SideId; fighter: number; reason: 'rate' | 'esquive' }
  | { t: 'cant'; side: SideId; fighter: number; reason: StatusId | 'energie' }
  | {
      t: 'damage';
      side: SideId;
      fighter: number;
      amount: number;
      hp: number;
      eff: -1 | 0 | 1;
      crit: boolean;
      blocked: boolean;
      source: DamageSource;
    }
  | { t: 'heal'; side: SideId; fighter: number; amount: number; hp: number }
  | { t: 'status'; side: SideId; fighter: number; status: StatusId; turns: number }
  | { t: 'statusEnd'; side: SideId; fighter: number; status: StatusId }
  | { t: 'mod'; side: SideId; fighter: number; stat: StatKey; stages: number }
  | { t: 'hype'; side: SideId; value: number }
  | { t: 'energy'; side: SideId; value: number }
  | { t: 'passive'; side: SideId; fighter: number; id: string; text: string }
  | { t: 'faint'; side: SideId; fighter: number }
  | { t: 'venue'; text: string }
  | { t: 'suddenDeath'; level: number }
  | { t: 'text'; text: string }
  | { t: 'end'; winner: SideId | 'draw'; reason: 'ko' | 'forfeit' | 'timeout' };

export interface BattleSetup {
  seed: number;
  venue?: VenueId;
  sides: [
    { playerId: string; name: string; cards: BattleCardInput[] },
    { playerId: string; name: string; cards: BattleCardInput[] },
  ];
}

export interface StepResult {
  state: BattleState;
  events: BattleEvent[];
}
