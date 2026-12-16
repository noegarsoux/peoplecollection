/**
 * Réglages de L'Arrière-salle (mini-jeux, paris, tournois).
 * Tous les chiffres sont ici. Les jetons sont ceux de la base (`Member.coins`), aucun argent réel.
 *
 * Échelle de la base, pour situer les gains : départ 100 jetons, bonus quotidien 50,
 * +5 par capture, combat d'entraînement 10/20/35, combat entre joueurs 30.
 */
export const MINIGAMES = {
  timeZone: "Europe/Paris",
  /** Même découpage que les modules économie et engagement : la journée de jeu finit à 6 h. */
  dayCutoffHour: 6,

  pool: {
    /** En dessous, les mini-jeux qui piochent dans les cartes du groupe restent fermés. */
    minCards: 4,
    /** Personnes différentes nécessaires pour les quiz (quatre propositions distinctes). */
    minPeople: 4,
  },

  /** Jetons gagnables par journée de jeu dans les jeux solo (Quitte ou double, quiz). */
  arcadeDailyCap: 60,

  /** Quitte ou double : le « plus ou moins » sur les stats, avec cagnotte à risquer. */
  hl: {
    maxSteps: 40,
    stepMs: 12_000,
    /** Marge accordée au réseau avant de compter un temps dépassé. */
    graceMs: 2_500,
    /** Tous les N bons choix, la cagnotte est à l'abri. */
    safeEvery: 5,
    /** Valeur du n-ième bon choix : 1, 1, 2, 2, 3, 3… */
    stepValue: (n: number) => 1 + Math.floor((n - 1) / 2),
    /** Le défi du jour rapporte ce bonus à la première tentative, hors plafond. */
    dailyPlayBonus: 10,
    /** Prime du vainqueur du défi du jour, versée le lendemain. */
    dailyWinnerBonus: 40,
    /** Il faut au moins ce score pour être sacré vainqueur du jour. */
    dailyWinnerMinScore: 3,
  },

  quiz: {
    potes: { questions: 8, questionMs: 12_000, maxPoints: 100, minPoints: 40, pointsPerCoin: 40, perfectBonus: 5 },
    robot: { targets: 5, questionMs: 45_000, points: [100, 80, 60, 45, 30, 15], pointsPerCoin: 25, perfectBonus: 5 },
    graceMs: 2_500,
  },

  bets: {
    minStake: 5,
    maxStake: 100,
    /** Total misé par joueur et par journée de jeu. */
    dailyStakeCap: 400,
    /** Marge du bookmaker : les cotes sont un peu en dessous du juste prix. */
    margin: 0.06,
    minOdds: 1.02,
    maxOdds: 15,
    /** Combats simulés pour estimer une cote. */
    simulations: 240,
    /** Combat permanent : un nouveau combat à chaque créneau. */
    slotMs: 2 * 60 * 60 * 1000,
    /** Combat express, lancé à la demande en soirée. */
    expressMs: 90_000,
    expressCooldownMs: 60_000,
    /** Durée de conservation d'un combat terminé. */
    keepMs: 48 * 60 * 60 * 1000,
    /** À partir de cette cote, un pari gagnant est annoncé dans le fil du groupe. */
    feedOdds: 4,
  },

  arena: {
    picks: 5,
    offersPerPick: 3,
    lineup: 3,
    maxWins: 5,
    maxLosses: 2,
    /** Cartes nécessaires dans le groupe pour ouvrir l'Arène. */
    minCards: 6,
    freeRunsPerDay: 1,
    maxRunsPerDay: 3,
    fee: 40,
    /** Jetons selon le nombre de victoires (0 à 5). */
    rewards: [5, 15, 30, 55, 85, 130],
    /** Puissance des équipes sauvages selon le nombre de victoires déjà acquises. */
    wildScale: [0.88, 0.96, 1.02, 1.08, 1.15],
    /** Chance d'affronter le fantôme d'un autre joueur quand il y en a. */
    ghostChance: 0.5,
    ghostsKept: 24,
    runTtlS: 36 * 60 * 60,
  },

  tournament: {
    sizes: [4, 8] as const,
    fees: [0, 20, 50] as const,
    maxNameLength: 32,
    /** Offert par la maison pour chaque joueur humain inscrit. */
    houseBonusPerHuman: 10,
    /** Tournois par groupe et par journée de jeu qui reçoivent le bonus de la maison. */
    bonusTournamentsPerDay: 3,
    /** Part de la cagnotte selon le rang. */
    split: { 4: [0.7, 0.3], 8: [0.6, 0.25, 0.075, 0.075] } as Record<number, number[]>,
    draft: { picks: 3, offersPerPick: 3, seconds: 75 },
    /** Rythme de la retransmission. */
    pacing: { firstRevealMs: 40_000, betweenMatchesMs: 25_000, betweenRoundsMs: 40_000 },
    /** Un tournoi resté en salle d'attente est annulé et remboursé après ce délai. */
    lobbyTtlMs: 30 * 60 * 1000,
    keepMs: 48 * 60 * 60 * 1000,
  },

  duel: {
    /** Jetons de participation pour un duel sur un téléphone, pour chacun des deux joueurs. */
    coins: 5,
    rewardedPerDay: 3,
    pli: { hand: 5 },
    reflex: { target: 5, pointsPerRule: 2, startMs: 950, minMs: 520, speedUp: 0.965, matchChance: 0.3, maxGap: 5 },
  },

  /** Carte de fidélité : une case par partie terminée, tous jeux confondus. */
  loyalty: { stamps: 10, stampsPerDay: 4, coins: 100 },

  /**
   * Ce que la salle raconte au module économie (XP, quêtes, succès, pass de saison).
   * Une partie compte pour la progression quand elle remplit une case de fidélité, donc
   * `loyalty.stampsPerDay` fois par jour. Les exploits ont chacun leur plafond par joueur et par
   * journée de jeu. Au-delà, les jetons et les classements de la salle continuent, la progression
   * attend le lendemain : la salle ne doit pas devenir une ferme à XP.
   */
  economyCaps: { "quiz.perfect": 2, "bet.won": 3, "arena.perfect": 1, "tournament.won": 2 },

  /** Alertes envoyées aux autres joueurs : pas plus d'une par sorte et par groupe dans ce délai. */
  notify: { expressEveryS: 30 * 60, tournamentEveryS: 10 * 60 },

  /** Mode apéro : conséquences affichées (jamais imposées) à la fin des jeux. */
  apero: {
    /** Au-delà, La Tournée envoie la personne à l'eau pour quelques tours. */
    waterAt: 10,
    waterTurns: 3,
    maxSipsPerRule: 3,
  },

  journalSize: 40,
} as const;

export type TournamentSize = (typeof MINIGAMES.tournament.sizes)[number];
