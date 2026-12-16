// Réponses de modèle plausibles, écrites à la main, pour tester sans appeler d'IA.

const signals = (o: Partial<Record<string, number>>) => ({
  energy: 4, confidence: 5, style: 4, chaos: 3, party: 5, chill: 5, social: 4, mystery: 2, novelty: 4, framing: 5, ...o,
});

export const canape = {
  screenClues: [] as string[],
  screenScore: 0,
  refusalCategory: "aucune",
  refused: false,
  refusalReason: "",
  peopleCount: 1,
  observations: [
    { category: "decor", detail: "assis au fond d'un canapé avec trois coussins", tag: "canapé moelleux" },
    { category: "accessoire", detail: "plaid à carreaux sur les épaules", tag: "plaid à carreaux" },
    { category: "nourriture_boisson", detail: "bol de chips posé sur les genoux", tag: "bol de chips" },
    { category: "expression", detail: "sourire tranquille, yeux mi-clos", tag: "sourire tranquille" },
  ],
  signals: signals({ energy: 1, chill: 10, party: 4, social: 2, chaos: 1, novelty: 3 }),
  type: "Chill",
  typeReason: "installé sous un plaid au milieu de la soirée",
  title: "Légende du Canapé",
  abilities: [
    { name: "Lancer de Chips", description: "Une chips bien placée fait plus mal qu'on ne croit.", kind: "frappe" },
    { name: "Plaid Impénétrable", description: "Rien ne traverse les carreaux.", kind: "bouclier" },
  ],
  flavor: "La soirée peut bien continuer, le plaid a déjà gagné.",
  lore: "On raconte que ce canapé était libre à 21 h. Depuis, personne n'a osé réclamer la place.",
  quote: "Je bouge pas, mais je vous écoute.",
  weakness: "Quand il faut aller ouvrir la porte",
};

export const dancefloor = {
  ...canape,
  observations: [
    { category: "action", detail: "saute les deux bras en l'air", tag: "bras en l'air" },
    { category: "lumiere", detail: "projecteurs roses et bleus", tag: "néons roses" },
    { category: "tenue", detail: "chemise à fleurs ouverte sur un t-shirt", tag: "chemise à fleurs" },
    { category: "ambiance", detail: "foule floue derrière", tag: "foule en fête" },
  ],
  signals: signals({ energy: 10, party: 9, social: 7, chaos: 6, chill: 1, novelty: 6, style: 6, framing: 6 }),
  type: "Danseur",
  typeReason: "en plein saut sur la piste",
  title: "Tornade à Fleurs",
  abilities: [
    { name: "Saut du Refrain", description: "Retombe pile sur le temps fort.", kind: "frappe" },
    { name: "Chemise au Vent", description: "Les fleurs tourbillonnent et touchent tout le monde.", kind: "zone" },
  ],
  flavor: "La gravité a demandé une pause, la chemise a refusé.",
  lore: "On raconte que la piste était vide avant ce saut. Trois chansons plus tard, on manquait de place.",
  quote: "Encore une et j'arrête. Promis.",
  weakness: "Les playlists trop calmes",
};

export const deguisement = {
  ...dancefloor,
  observations: [
    { category: "tenue", detail: "costume complet de dinosaure gonflable", tag: "dinosaure gonflable" },
    { category: "objet", detail: "tient un plateau de jeu de société", tag: "plateau de jeu" },
    { category: "decor", detail: "cuisine avec guirlandes", tag: "guirlandes" },
    { category: "pose", detail: "pose de vainqueur, un pied sur une chaise", tag: "pose de vainqueur" },
  ],
  signals: signals({ novelty: 10, style: 10, confidence: 9, chaos: 7, framing: 8, energy: 6, party: 7 }),
  type: "Chaos",
  typeReason: "dinosaure gonflable dans une cuisine",
  title: "Menace du Jurassique",
  abilities: [
    { name: "Petits Bras, Gros Coup", description: "La portée est courte, l'effet est immense.", kind: "frappe" },
    { name: "Entrée Gonflée", description: "Passe la porte de travers, tout le monde se fige.", kind: "etourdir" },
  ],
  flavor: "Soixante-cinq millions d'années d'attente pour cette soirée.",
  lore: "On raconte que le costume s'est dégonflé une seule fois, par respect, pendant un discours.",
  quote: "Rawr. C'est tout ce que j'ai à dire.",
  weakness: "Les portes étroites",
};

export const grillePain = {
  ...canape,
  refusalCategory: "pas_d_humain",
  refused: true,
  refusalReason: "Joli grille-pain, mais il ne sait pas encore se battre.",
  peopleCount: 0,
  observations: [],
  signals: signals({}),
  title: "",
  flavor: "",
  lore: "",
  quote: "",
  weakness: "",
};
