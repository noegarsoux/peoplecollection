/**
 * Réglages de la couche d'engagement (Potédex, primes, drôlerie, séries, rafales, notifications).
 * Tous les chiffres sont ici. Les jetons sont ceux de la base (`Member.coins`).
 */
export const ENGAGEMENT = {
  timeZone: "Europe/Paris",
  /** Même découpage que le module économie : la journée de jeu finit à 6h, la soirée va de 21h à 5h. */
  dayCutoffHour: 6,
  soiree: { startHour: 21, endHour: 5 },

  potedex: {
    /** Paliers de complétion (part des membres du groupe capturés au moins une fois par toi). */
    milestones: [
      { pct: 25, coins: 25 },
      { pct: 50, coins: 60 },
      { pct: 75, coins: 120 },
      { pct: 100, coins: 300 },
    ],
    /** Premier·e du groupe à capturer un membre. */
    discoveryCoins: 15,
    /** Il faut au moins ce nombre de membres pour que les paliers paient (sinon un duo complète en 2 photos). */
    minMembersForRewards: 3,
  },

  wanted: {
    /** Avis de recherche du jour : cibles tirées parmi les membres les moins capturés récemment. */
    targetsPerDay: 2,
    minMembers: 3,
    baseReward: 30,
    perDaySinceCaptured: 8,
    maxReward: 200,
    /** Part de la prime pour le 1er, le 2e chasseur. Les suivants : rien. */
    shares: [1, 0.5],
    /** Prime de cavale : versée à la cible qui a tenu toute la journée. */
    cavaleCoins: 20,
  },

  bounties: {
    min: 20,
    max: 300,
    maxActivePerPoster: 2,
    durationHours: 48,
    /** Part de la prime offerte (par le jeu, pas par le poseur) à la cible qui n'a pas été prise. */
    cavaleShare: 0.25,
    /** Motifs au choix : jamais de texte libre, pour éviter les règlements de comptes. */
    motives: [
      "Sait des choses",
      "Témoin gênant",
      "A survécu à trop de soirées",
      "Doit un kebab à la mafia",
      "Introuvable depuis l'after",
      "Trop longtemps sans carte",
      "A volé la playlist",
      "Dernier·e à partir, premier·e à nier",
    ],
  },

  funny: {
    /** Réactions possibles sur une carte et leur poids en points de drôlerie. */
    reactions: { "😂": 1, "💀": 2, "🔥": 1, "👑": 1 } as Record<string, number>,
    /** Paliers de drôlerie d'une carte : jetons pour la personne qui a pris la photo, et pour la star si elle est membre. */
    tiers: [
      { score: 3, creator: 10, star: 5, label: "Ça fait sourire" },
      { score: 8, creator: 30, star: 15, label: "Le groupe pleure de rire" },
      { score: 15, creator: 80, star: 40, label: "Culte" },
    ],
    /** Photo de la semaine : la carte la plus drôle de la semaine passée. */
    weeklyAward: { minScore: 3, coins: 100 },
  },

  streak: {
    /** Série de chasse : jours de jeu consécutifs avec au moins une capture. */
    milestones: [
      { days: 3, coins: 30 },
      { days: 7, coins: 100 },
      { days: 14, coins: 250 },
      { days: 30, coins: 600 },
    ],
  },

  street: {
    /** Première carte d'un archétype × rareté dans ton dex de la rue. */
    newSlotCoins: { commune: 5, "peu-commune": 8, rare: 12, epique: 20, legendaire: 40, mythique: 80 } as Record<string, number>,
    /** Toutes les raretés d'un même archétype. */
    fullRowCoins: 150,
    /** L'inconnu·e a dit oui. */
    culotCoins: 20,
  },

  rafale: {
    /** Captures de personnes différentes à moins de N minutes d'intervalle. */
    windowMinutes: 15,
    perStep: 5,
    maxBonus: 30,
  },

  push: {
    /** Pas plus de N notifications push par personne et par jour de jeu (la boîte de réception garde tout). */
    maxPerDay: 6,
  },

  inboxSize: 60,
  logSize: 300,
} as const;

export type NotifKind =
  | "capture-toi"
  | "prime-sur-toi"
  | "prime-gagnee"
  | "prime-ratee"
  | "cavale"
  | "depasse"
  | "derniere-personne"
  | "potedex"
  | "drole"
  | "photo-semaine"
  | "serie"
  | "serie-danger"
  | "rafale"
  | "recap"
  // Alertes envoyées par les autres modules, via notify() (branchées dans lib/wiring.ts).
  | "collection"
  | "objectif"
  | "accord"
  | "echange"
  | "duel"
  | "jeux";

/** Types de notifications qu'on peut couper une par une. */
export const NOTIF_LABELS: Record<NotifKind, string> = {
  "capture-toi": "Quelqu'un t'a capturé·e",
  "prime-sur-toi": "Ta tête est mise à prix",
  "prime-gagnee": "Primes encaissées",
  "prime-ratee": "Primes ratées",
  cavale: "Primes de cavale",
  depasse: "On t'a dépassé·e au Potédex",
  "derniere-personne": "Plus qu'une personne à capturer",
  potedex: "Paliers du Potédex",
  drole: "Ta photo fait rire",
  "photo-semaine": "Photo de la semaine",
  serie: "Série de chasse",
  "serie-danger": "Série en danger",
  rafale: "Rafales",
  recap: "Récap de soirée",
  collection: "Collections partagées",
  objectif: "Objectifs du groupe",
  accord: "Cartes qui attendent ton accord",
  echange: "Propositions d'échange",
  duel: "Défis en combat",
  jeux: "Mini-jeux : combats express et tournois",
};
