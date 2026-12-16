import type { StatusId } from '../types';

export interface StatusDef {
  id: StatusId;
  name: string;
  emoji: string;
  negative: boolean;
  /** Disparaît quand le combattant quitte le terrain. */
  volatile: boolean;
  desc: string;
}

export const STATUSES: Record<StatusId, StatusDef> = {
  bourre: { id: 'bourre', name: 'Bourré', emoji: '🍺', negative: true, volatile: false, desc: 'Attaque +30 %, précision −25, et 20 % de risque de se prendre les pieds dans le tapis.' },
  endormi: { id: 'endormi', name: 'Endormi', emoji: '😴', negative: true, volatile: false, desc: 'Ne peut pas agir. Se réveille en prenant un coup.' },
  pls: { id: 'pls', name: 'En PLS', emoji: '🫠', negative: true, volatile: false, desc: 'Passe son prochain tour, puis est immunisé un tour.' },
  seum: { id: 'seum', name: 'Le seum', emoji: '😤', negative: true, volatile: false, desc: 'Perd 8 % de ses PV max à chaque fin de tour.' },
  charme: { id: 'charme', name: 'Sous le charme', emoji: '😍', negative: true, volatile: true, desc: 'Inflige 50 % de dégâts en moins.' },
  chauffe: { id: 'chauffe', name: 'Chauffé', emoji: '🤬', negative: true, volatile: true, desc: 'Ne peut ni se mettre en garde ni utiliser de capacité de soutien.' },
  ghoste: { id: 'ghoste', name: 'Ghosté', emoji: '👻', negative: true, volatile: true, desc: 'Ne peut pas quitter le terrain.' },
  affiche: { id: 'affiche', name: 'Affiché', emoji: '📸', negative: true, volatile: false, desc: 'Subit 25 % de dégâts en plus.' },
  enfeu: { id: 'enfeu', name: 'En feu', emoji: '🔥', negative: false, volatile: false, desc: 'Coups critiques +20 %, hype gagnée doublée.' },
  videur: { id: 'videur', name: 'Videur', emoji: '🛡️', negative: false, volatile: false, desc: 'Un bouclier absorbe les prochains dégâts.' },
  insaisissable: { id: 'insaisissable', name: 'Insaisissable', emoji: '💨', negative: false, volatile: true, desc: 'Esquive la prochaine attaque.' },
  hydrate: { id: 'hydrate', name: 'Hydraté', emoji: '💧', negative: false, volatile: false, desc: 'Récupère 8 % de ses PV max à chaque fin de tour.' },
};
