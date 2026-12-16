import type { BattleType } from '../types';

export interface PassiveDef {
  id: string;
  name: string;
  desc: string;
}

/** Chaque type a un talent passif, actif pour toutes ses cartes. */
export const PASSIVES: Record<BattleType, PassiveDef> = {
  Ambianceur: { id: 'chaud-patate', name: 'Chaud patate', desc: 'Gagne 30 % de hype en plus.' },
  Chill: { id: 'imperturbable', name: 'Imperturbable', desc: 'Subit 12 % de dégâts en moins.' },
  'Stratège': { id: 'anticipation', name: 'Anticipation', desc: 'Ne rate jamais, ne subit pas de coup critique et gagne 1 énergie de plus par tour.' },
  Chaos: { id: 'imprevisible', name: 'Imprévisible', desc: 'Ses dégâts varient de ×0,7 à ×1,4.' },
  Danseur: { id: 'entree-en-piste', name: 'Entrée en piste', desc: 'Gagne un cran de vitesse à chaque entrée sur le terrain.' },
  Charmeur: { id: 'irresistible', name: 'Irrésistible', desc: 'Ses statuts ont 20 % de chances en plus de passer et il récupère 12 % des dégâts qu’il inflige.' },
  Gourmand: { id: 'bon-appetit', name: 'Bon appétit', desc: 'Récupère 6 % de ses PV max à chaque fin de tour.' },
  Nocturne: { id: 'oiseau-de-nuit', name: 'Oiseau de nuit', desc: 'Inflige 3 % de dégâts en plus par tour écoulé (max +30 %).' },
};

export const SYNERGIES: Record<string, { name: string; desc: string }> = {
  duo: { name: 'Duo', desc: 'Deux cartes du même type : +10 % de PV pour elles.' },
  clan: { name: 'Clan', desc: 'Trois cartes du même type : +10 % de PV et 25 de hype au départ.' },
  heteroclite: { name: 'Bande hétéroclite', desc: 'Trois types différents : +1 énergie au départ.' },
  potes: { name: 'Souvenirs communs', desc: 'Des cartes capturées à la même soirée : +10 de hype au départ.' },
};
