import type { AbilityKind } from '../../../lib/game';
import type { BattleType, Effect, MoveDef } from '../types';

type M = Omit<MoveDef, 'id'>;
const atk = (
  type: BattleType | null,
  slot: MoveDef['slot'],
  name: string,
  power: number,
  cost: number,
  desc: string,
  effects: Effect[] = [],
  extra: Partial<MoveDef> = {},
): M => ({ name, type, slot, category: 'frappe', power, accuracy: 100, cost, effects, desc, ...extra });
const sup = (
  type: BattleType | null,
  slot: MoveDef['slot'],
  name: string,
  cost: number,
  desc: string,
  effects: Effect[],
  extra: Partial<MoveDef> = {},
): M => ({ name, type, slot, category: 'soutien', power: 0, accuracy: 101, cost, effects, desc, ...extra });

const defs: Record<string, M> = {
  // --- Attaques de base (gratuites), une par type -----------------------------
  base_Ambianceur: atk('Ambianceur', 'base', 'Coup de chaud', 50, 0, 'Frappe et fait monter la hype (+6).', [{ k: 'hype', amount: 6 }]),
  base_Chill: atk('Chill', 'base', 'Force tranquille', 46, 0, 'Frappe avec sa défense plutôt que son attaque.', [], { scale: 'def' }),
  'base_Stratège': atk('Stratège', 'base', 'Coup calculé', 56, 0, 'Ne rate jamais.', [], { accuracy: 101 }),
  base_Chaos: atk('Chaos', 'base', 'Coup au pif', 58, 0, 'Puissant mais imprécis (85).', [], { accuracy: 85 }),
  base_Danseur: atk('Danseur', 'base', 'Pas chassé', 40, 0, 'Frappe avec sa vitesse plutôt que son attaque.', [], { scale: 'spd' }),
  base_Charmeur: atk('Charmeur', 'base', "Clin d'œil", 48, 0, 'Récupère 25 % des dégâts infligés.', [{ k: 'drain', pct: 25 }]),
  base_Gourmand: atk('Gourmand', 'base', 'Coup de fourchette', 46, 0, 'Récupère 4 % de ses PV.', [{ k: 'heal', pct: 4 }]),
  base_Nocturne: atk('Nocturne', 'base', 'Coup en douce', 46, 0, '25 % de chances d’afficher la cible (+25 % de dégâts subis).', [{ k: 'status', status: 'affiche', on: 'foe', chance: 25, turns: 2 }]),

  // --- Capacités signature : le genre vient de la carte, le nom aussi --------
  sig_frappe: atk(null, 'signature', 'Grosse frappe', 95, 4, 'Un énorme coup (précision 95).', [], { accuracy: 95 }),
  sig_zone: atk(null, 'signature', 'Attaque de zone', 62, 4, 'Touche l’adversaire et éclabousse son banc (10 % de leurs PV).', [{ k: 'splash', pct: 10 }]),
  sig_soin: sup(null, 'signature', 'Soin', 4, 'Récupère 35 % de ses PV et soigne le banc de 10 %.', [{ k: 'heal', pct: 35 }, { k: 'teamHeal', pct: 10 }], { cooldown: 2 }),
  sig_boost: sup(null, 'signature', 'Boost', 2, 'Attaque +2 crans et passe En feu 3 tours.', [{ k: 'mod', stat: 'atk', stages: 2, on: 'self' }, { k: 'status', status: 'enfeu', on: 'self', chance: 100, turns: 3 }], { cooldown: 1 }),
  sig_bouclier: sup(null, 'signature', 'Bouclier', 3, 'Bouclier de 30 % des PV max pendant 3 tours, défense +1 cran.', [{ k: 'shield', pct: 30, turns: 3 }, { k: 'mod', stat: 'def', stages: 1, on: 'self' }], { cooldown: 2 }),
  sig_drain: atk(null, 'signature', 'Drain', 72, 4, 'Récupère la moitié des dégâts infligés.', [{ k: 'drain', pct: 50 }]),
  sig_etourdir: atk(null, 'signature', 'Étourdissement', 52, 4, '45 % de chances de mettre la cible en PLS.', [{ k: 'status', status: 'pls', on: 'foe', chance: 45, turns: 1 }], { cooldown: 2 }),

  // --- Ambianceur : hype et gros dégâts ---------------------------------------
  amb_chenille: atk('Ambianceur', 'special', 'Chenille infernale', 72, 3, 'Embarque tout le monde : +15 de hype.', [{ k: 'hype', amount: 15 }]),
  amb_shots: sup('Ambianceur', 'special', 'Shot ! Shot ! Shot !', 2, 'Attaque +2 crans… mais finit Bourré 3 tours.', [{ k: 'mod', stat: 'atk', stages: 2, on: 'self' }, { k: 'status', status: 'bourre', on: 'self', chance: 100, turns: 3 }]),
  amb_confettis: atk('Ambianceur', 'special', 'Canon à confettis', 55, 3, 'Affiche la cible pendant 3 tours (+25 % de dégâts subis).', [{ k: 'status', status: 'affiche', on: 'foe', chance: 100, turns: 3 }]),
  ult_Ambianceur: atk('Ambianceur', 'ultime', 'Feu à la soirée', 130, 0, 'Dégâts massifs, éclabousse le banc (15 %) et passe En feu.', [{ k: 'splash', pct: 15 }, { k: 'status', status: 'enfeu', on: 'self', chance: 100, turns: 3 }], { ultimate: true, accuracy: 101 }),

  // --- Chill : encaisse et renvoie -------------------------------------------
  chi_sieste: sup('Chill', 'special', 'Sieste éclair', 3, 'Récupère 45 % de ses PV mais s’endort 1 tour.', [{ k: 'heal', pct: 45 }, { k: 'status', status: 'endormi', on: 'self', chance: 100, turns: 1 }], { cooldown: 3 }),
  chi_couler: sup('Chill', 'special', 'Laisse couler', 2, 'Efface ses statuts négatifs et pose un bouclier de 22 % pendant 2 tours.', [{ k: 'cleanse' }, { k: 'shield', pct: 22, turns: 2 }], { cooldown: 1 }),
  chi_karma: atk('Chill', 'special', 'Retour de karma', 78, 3, 'Frappe avec sa défense. Plus fort quand il est mal en point.', [{ k: 'desperate', mult: 1.4 }], { scale: 'def' }),
  ult_Chill: sup('Chill', 'ultime', 'Zen absolu', 0, 'Récupère 50 % de ses PV, soigne le banc de 25 %, efface ses statuts et pose un bouclier de 20 %.', [{ k: 'cleanse' }, { k: 'heal', pct: 50 }, { k: 'teamHeal', pct: 25 }, { k: 'shield', pct: 20, turns: 3 }], { ultimate: true }),

  // --- Stratège : précision et préparation -----------------------------------
  str_plan: sup('Stratège', 'special', 'Plan en trois parties', 2, 'Attaque +1 cran, vitesse +1 cran, +1 énergie.', [{ k: 'mod', stat: 'atk', stages: 1, on: 'self' }, { k: 'mod', stat: 'spd', stages: 1, on: 'self' }, { k: 'energy', amount: 1, on: 'self' }], { cooldown: 1 }),
  str_mat: atk('Stratège', 'special', 'Échec et mat', 74, 3, 'Dégâts doublés si la cible a moins de 35 % de ses PV.', [{ k: 'execute', below: 35, mult: 2 }], { accuracy: 101 }),
  str_faible: atk('Stratège', 'special', 'Point faible', 60, 2, 'Baisse la défense de la cible de 2 crans.', [{ k: 'mod', stat: 'def', stages: -2, on: 'foe' }], { accuracy: 101 }),
  'ult_Stratège': atk('Stratège', 'ultime', 'Coup de maître', 135, 0, 'Traverse la garde et les boucliers, et rend 3 énergies.', [{ k: 'pierce' }, { k: 'energy', amount: 3, on: 'self' }], { ultimate: true, accuracy: 101 }),

  // --- Chaos : le hasard comme arme ------------------------------------------
  cha_roulette: atk('Chaos', 'special', 'Roulette russe', 0, 2, 'Un effet au hasard : énorme coup, PLS, vol de hype, soin… ou retour de bâton.', [{ k: 'roulette' }], { accuracy: 101 }),
  cha_table: atk('Chaos', 'special', 'Renverser la table', 62, 3, 'Force l’adversaire à changer de combattant.', [{ k: 'forceSwitch' }]),
  cha_nimp: atk('Chaos', 'special', "N'importe quoi", 30, 3, 'Frappe 2 à 4 fois.', [{ k: 'multiHit', min: 2, max: 4 }], { accuracy: 90 }),
  ult_Chaos: atk('Chaos', 'ultime', 'Apocalypse du salon', 105, 0, 'Dégâts massifs, la cible finit Bourrée avec le seum, le banc est éclaboussé (15 %). Contrecoup de 10 %.', [{ k: 'status', status: 'bourre', on: 'foe', chance: 100, turns: 3 }, { k: 'status', status: 'seum', on: 'foe', chance: 100, turns: 3 }, { k: 'splash', pct: 15 }, { k: 'recoil', pct: 10 }], { ultimate: true, accuracy: 101 }),

  // --- Danseur : la vitesse fait les dégâts ----------------------------------
  dan_moonwalk: sup('Danseur', 'special', 'Moonwalk', 2, 'Esquive la prochaine attaque et gagne 1 cran de vitesse.', [{ k: 'status', status: 'insaisissable', on: 'self', chance: 100, turns: 2 }, { k: 'mod', stat: 'spd', stages: 1, on: 'self' }], { cooldown: 2, priority: 1 }),
  dan_battle: atk('Danseur', 'special', 'Battle de danse', 58, 3, 'Frappe en premier, avec sa vitesse.', [], { scale: 'spd', priority: 1 }),
  dan_piste: sup('Danseur', 'special', 'Viens sur la piste', 2, 'La cible est Chauffée 3 tours et Ghostée 2 tours : plus de fuite ni de soutien.', [{ k: 'status', status: 'chauffe', on: 'foe', chance: 100, turns: 3 }, { k: 'status', status: 'ghoste', on: 'foe', chance: 100, turns: 2 }], { accuracy: 95 }),
  ult_Danseur: atk('Danseur', 'ultime', 'Chorégraphie parfaite', 38, 0, 'Trois frappes avec sa vitesse, puis vitesse +1 cran.', [{ k: 'multiHit', min: 3, max: 3 }, { k: 'mod', stat: 'spd', stages: 1, on: 'self' }], { ultimate: true, scale: 'spd', accuracy: 101 }),

  // --- Charmeur : statuts et vol ---------------------------------------------
  crm_regard: sup('Charmeur', 'special', 'Regard de braise', 2, 'La cible tombe Sous le charme 2 tours (−50 % de dégâts).', [{ k: 'status', status: 'charme', on: 'foe', chance: 100, turns: 2 }], { accuracy: 92 }),
  crm_baiser: atk('Charmeur', 'special', 'Baiser volé', 66, 3, 'Récupère la moitié des dégâts et vole 15 de hype.', [{ k: 'drain', pct: 50 }, { k: 'stealHype', amount: 15 }]),
  crm_rateau: atk('Charmeur', 'special', 'Râteau monumental', 78, 4, 'Dégâts ×1,5 si la cible a un statut négatif.', [{ k: 'punish', mult: 1.5 }]),
  ult_Charmeur: atk('Charmeur', 'ultime', 'Coup de foudre', 95, 0, 'La cible tombe Sous le charme 3 tours et perd 30 de hype à ton profit.', [{ k: 'status', status: 'charme', on: 'foe', chance: 100, turns: 3 }, { k: 'stealHype', amount: 30 }], { ultimate: true, accuracy: 101 }),

  // --- Gourmand : increvable -------------------------------------------------
  gou_kebab: sup('Gourmand', 'special', 'Kebab de minuit', 3, 'Récupère 28 % de ses PV et reste Hydraté 3 tours.', [{ k: 'heal', pct: 28 }, { k: 'status', status: 'hydrate', on: 'self', chance: 100, turns: 3 }], { cooldown: 2 }),
  gou_bouffe: atk('Gourmand', 'special', 'Bataille de bouffe', 64, 3, '60 % de chances de donner le seum 3 tours.', [{ k: 'status', status: 'seum', on: 'foe', chance: 60, turns: 3 }]),
  gou_part: atk('Gourmand', 'special', 'Dernière part', 70, 3, 'Récupère 40 % des dégâts. Plus fort quand il est mal en point.', [{ k: 'drain', pct: 40 }, { k: 'desperate', mult: 1.3 }]),
  ult_Gourmand: sup('Gourmand', 'ultime', 'Festin royal', 0, 'Récupère 60 % de ses PV, efface ses statuts, attaque et défense +1 cran, banc soigné de 15 %.', [{ k: 'cleanse' }, { k: 'heal', pct: 60 }, { k: 'teamHeal', pct: 15 }, { k: 'mod', stat: 'atk', stages: 1, on: 'self' }, { k: 'mod', stat: 'def', stages: 1, on: 'self' }], { ultimate: true }),

  // --- Nocturne : coups bas et sommeil ---------------------------------------
  noc_berceuse: sup('Nocturne', 'special', 'Berceuse', 3, 'Endort la cible 2 tours (précision 75).', [{ k: 'status', status: 'endormi', on: 'foe', chance: 100, turns: 2 }], { accuracy: 75, cooldown: 3 }),
  noc_ghosting: sup('Nocturne', 'special', 'Ghosting', 2, 'La cible est Ghostée 3 tours et perd 2 énergies.', [{ k: 'status', status: 'ghoste', on: 'foe', chance: 100, turns: 3 }, { k: 'energy', amount: -2, on: 'foe' }], { accuracy: 100 }),
  noc_embuscade: atk('Nocturne', 'special', 'Embuscade', 56, 3, 'Frappe en premier. 50 % de chances d’afficher la cible.', [{ k: 'status', status: 'affiche', on: 'foe', chance: 50, turns: 3 }], { priority: 1 }),
  ult_Nocturne: atk('Nocturne', 'ultime', 'Nuit blanche', 105, 0, 'Traverse la garde, donne le seum 3 tours et retire 3 énergies.', [{ k: 'pierce' }, { k: 'status', status: 'seum', on: 'foe', chance: 100, turns: 3 }, { k: 'energy', amount: -3, on: 'foe' }], { ultimate: true, accuracy: 101 }),
};

export const MOVES: Record<string, MoveDef> = Object.fromEntries(
  Object.entries(defs).map(([id, m]) => [id, { id, ...m }]),
);

export const SPECIALS: Record<BattleType, [string, string, string]> = {
  Ambianceur: ['amb_chenille', 'amb_shots', 'amb_confettis'],
  Chill: ['chi_sieste', 'chi_couler', 'chi_karma'],
  'Stratège': ['str_plan', 'str_mat', 'str_faible'],
  Chaos: ['cha_roulette', 'cha_table', 'cha_nimp'],
  Danseur: ['dan_moonwalk', 'dan_battle', 'dan_piste'],
  Charmeur: ['crm_regard', 'crm_baiser', 'crm_rateau'],
  Gourmand: ['gou_kebab', 'gou_bouffe', 'gou_part'],
  Nocturne: ['noc_berceuse', 'noc_ghosting', 'noc_embuscade'],
};

export const SIGNATURES: Record<AbilityKind, string> = {
  frappe: 'sig_frappe',
  zone: 'sig_zone',
  soin: 'sig_soin',
  boost: 'sig_boost',
  bouclier: 'sig_bouclier',
  drain: 'sig_drain',
  etourdir: 'sig_etourdir',
};

export const GUARD_COST = 1;
