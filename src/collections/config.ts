// Tous les réglages des collections partagées et des objectifs de groupe.

export const COLLECTIONS = {
  /** Une collection naît quand elle compte ce nombre de personnes distinctes… */
  birthPersons: 3,
  /** …capturées par au moins ce nombre de joueurs différents. */
  birthCapturers: 2,
  /** En dessous, mais à partir de ce nombre de personnes, la collection est « en vue ». */
  teaserPersons: 2,
  /**
   * Personnes sans compte dans le groupe (inconnus de la rue, potes non tagués) : un même joueur peut en
   * apporter au plus ce nombre PAR JOUR dans une même collection ou un même objectif. Taguer le membre
   * photographié lève la limite. Avec l'anti-doublon sur la tenue (dedupe.ts), c'est le garde-fou contre
   * « trois photos du même pote sous trois surnoms » : tricher prend des jours, chasser pour de vrai non.
   */
  maxUnlinkedPerCapturerPerDay: 3,
  /**
   * Anti-doublon à la capture (dedupe.ts) : une nouvelle carte sans membre tagué est rattachée à une carte
   * récente du même joueur si la tenue décrite par l'IA est presque la même.
   */
  dedupeWindowHours: 6,
  dedupeMinSimilarity: 0.6,
  dedupeMinWords: 3,

  /** Paliers par personnes distinctes. Chaque contributeur reçoit `coins`, celui qui fait passer le palier `finisherBonus` en plus. */
  tiers: [
    { persons: 3, label: "Ouverte", coins: 20 },
    { persons: 5, label: "Bronze", coins: 40 },
    { persons: 8, label: "Argent", coins: 80 },
    { persons: 12, label: "Or", coins: 150 },
  ],
  finisherBonus: 0.5,
  /** « Complète » : tous les membres du groupe sont dans la collection (groupes d'au moins `minMembers`). */
  complete: { label: "Complète", coins: 250, minMembers: 4 },
};

export const GOALS = {
  /** Les objectifs changent chaque lundi à 6h (heure de Paris), comme la journée de jeu de l'économie. */
  dayStartHour: 6,
  /** Cible = nombre de membres du groupe, bornée (les inconnus de la rue comptent aussi). */
  minTarget: 4,
  maxTarget: 10,
  /** Récompense de chaque membre du groupe quand l'objectif est atteint, plus un bonus par personne apportée. */
  everyoneCoins: 60,
  perPersonCoins: 15,
  /** Traits tirés au sort pour les objectifs (des choses qu'on croise en soirée). */
  actionPool: ["action:danse", "action:chante", "action:trinque", "action:selfie", "action:grimace", "action:fourire", "action:brasenlair", "action:calin", "action:mange", "action:joue", "action:pointe"],
  thingPool: ["tenue:chapeau", "tenue:lunettessoleil", "tenue:deguisement", "tenue:capuche", "objet:biere", "objet:vin", "objet:cocktail", "objet:malbouffe", "objet:bouteille", "lieu:canape", "lieu:cuisine", "lieu:dehors", "lieu:piste", "lieu:table"],
};
