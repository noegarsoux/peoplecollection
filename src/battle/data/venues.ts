import type { BattleType, VenueId } from '../types';

export interface VenueDef {
  id: VenueId;
  name: string;
  emoji: string;
  /** Types qui infligent 15 % de dégâts en plus ici. */
  boosts: [BattleType, BattleType];
  rule: string;
  /** Dégradé CSS du décor. */
  backdrop: string;
}

export const VENUES: Record<VenueId, VenueDef> = {
  appart: { id: 'appart', name: 'Appart étudiant', emoji: '🏠', boosts: ['Ambianceur', 'Chaos'], rule: 'Les voisins ont le sommeil léger : la fin de soirée arrive 4 tours plus tôt.', backdrop: 'linear-gradient(160deg,#3b1d0f,#a8431a 55%,#f0a04b)' },
  boite: { id: 'boite', name: 'Boîte de nuit', emoji: '🪩', boosts: ['Danseur', 'Charmeur'], rule: 'On n’y voit rien : précision −10. La foule est chaude : hype +50 %.', backdrop: 'linear-gradient(160deg,#12002b,#5b0f8f 50%,#ff2f8a)' },
  jeux: { id: 'jeux', name: 'Soirée jeux de société', emoji: '🎲', boosts: ['Stratège', 'Chill'], rule: 'Tout le monde suit les règles : aucun coup critique.', backdrop: 'linear-gradient(160deg,#0b1f3a,#1f4f8f 55%,#5fb0c9)' },
  kebab: { id: 'kebab', name: 'Kebab de 4 h', emoji: '🥙', boosts: ['Gourmand', 'Nocturne'], rule: 'Sauce blanche pour tout le monde : les combattants actifs récupèrent 4 % de PV par tour.', backdrop: 'linear-gradient(160deg,#1c1a12,#5a5216 55%,#c7b53a)' },
  rooftop: { id: 'rooftop', name: 'Rooftop', emoji: '🌇', boosts: ['Charmeur', 'Ambianceur'], rule: 'La vue donne des ailes : le Moment de gloire se déclenche dès 80 de hype.', backdrop: 'linear-gradient(160deg,#1a1040,#b0396b 55%,#ffb35c)' },
  after: { id: 'after', name: 'After chelou', emoji: '🌀', boosts: ['Nocturne', 'Chaos'], rule: 'Plus personne ne sait quelle heure il est : les statuts durent 1 tour de plus.', backdrop: 'linear-gradient(160deg,#050510,#27275c 55%,#7a3cff)' },
  festival: { id: 'festival', name: 'Festival', emoji: '🎪', boosts: ['Danseur', 'Gourmand'], rule: 'Food trucks à volonté : +1 énergie par tour.', backdrop: 'linear-gradient(160deg,#0f2b1a,#1f8f5a 55%,#f5d547)' },
  brunch: { id: 'brunch', name: 'Brunch du lendemain', emoji: '🥐', boosts: ['Chill', 'Stratège'], rule: 'Gueule de bois générale : on démarre avec 1 énergie, mais 30 de hype.', backdrop: 'linear-gradient(160deg,#2b2118,#c98b4a 55%,#ffe9b8)' },
};

export const VENUE_IDS = Object.keys(VENUES) as VenueId[];
