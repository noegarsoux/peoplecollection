/**
 * Tous les textes de L'Arrière-salle.
 *
 * Ton : humour noir de comptoir, faits divers, bookmaker désabusé. Les blagues visent le jeu,
 * la nuit, la cagnotte et ce que les gens font en soirée. Jamais le corps, le visage, l'âge,
 * l'origine, la religion, le handicap, l'orientation, le genre, la maladie ou la dépendance.
 * Les textes moqueurs sur une personne précise viennent des cartes elles-mêmes (déjà filtrés
 * par le générateur) : ici, rien n'est écrit sur quelqu'un en particulier.
 */
import type { CardType } from "../../lib/game.ts";
import type { Rand } from "./util.ts";

export const fill = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));

export const say = (rand: Rand, list: readonly string[], vars: Record<string, string | number> = {}) =>
  fill(list[Math.floor(rand() * list.length)], vars);

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

// ---------------------------------------------------------------------------
// La salle

export const HUB = {
  name: "L'Arrière-salle",
  pitch: "Mini-jeux, paris et tournois avec les cartes du groupe.",
  taglines: [
    "Ici, on parie des jetons qui n'existent pas sur des gens qui existent vraiment.",
    "Jeux d'argent fictif. Les amitiés perdues, elles, sont réelles.",
    "La maison ne triche pas. Elle n'en a pas besoin.",
    "Entrée libre, sortie plus pauvre.",
    "Aucun animal n'a été maltraité. Pour tes potes, on ne garantit rien.",
    "Le bookmaker connaît tes amis mieux que toi. Il a lu leurs cartes.",
  ],
  closed: "Il faut au moins {n} cartes de {p} personnes différentes dans le groupe pour ouvrir la salle. Va prendre des photos, on garde ta place.",
  optOutOn: "Tes cartes ne sortent plus dans les mini-jeux.",
  optOutOff: "Tes cartes peuvent de nouveau sortir dans les mini-jeux.",
};

export const GAMES = {
  hl: { name: "Quitte ou double", pitch: "Plus ou moins ? Chaque bon choix gonfle la cagnotte. Une erreur et elle fond." },
  potes: { name: "Quiz des potes", pitch: "Huit questions sur les cartes du groupe. Plus tu réponds vite, plus ça paie." },
  robot: { name: "Portrait-robot", pitch: "Identifie le suspect avec le moins d'indices possible." },
  ring: { name: "Le Ring", pitch: "Des combats d'exhibition, des cotes, et ta cagnotte en jeu." },
  arena: { name: "L'Arène", pitch: "Draft cinq cartes parmi celles de tout le groupe, puis tiens jusqu'à cinq victoires." },
  tournoi: { name: "Le Tournoi", pitch: "Quatre ou huit équipes, élimination directe, retransmission en direct et paris sur chaque match." },
  pli: { name: "Le Pli", pitch: "Cinq cartes chacun, cinq manches, la stat tombe au dernier moment." },
  flash: { name: "Flash", pitch: "Une consigne, des cartes qui défilent. Le premier qui tape quand il faut marque." },
  tournee: { name: "La Tournée", pitch: "On pioche une carte du groupe, son type fait la loi. Pour toute la table." },
} as const;

// ---------------------------------------------------------------------------
// Quitte ou double

export const HL = {
  question: "{right} a plus ou moins de {stat} que {left} ?",
  wrong: [
    "Raté. Le vigile te raccompagne.",
    "Perdu. La maison remercie ta générosité.",
    "Faux. On prévient ta famille ou tu t'en charges ?",
    "Raté. C'était pourtant écrit sur sa carte.",
    "Perdu. Tu connais mal tes amis, et ça commence à se voir.",
    "Non. Repose en paix, petite cagnotte.",
    "Raté. Minute de silence pour tes jetons.",
    "Faux. Le constat d'assurance est déjà rempli.",
  ],
  timeout: [
    "Trop lent. Le chrono a encaissé à ta place.",
    "Temps écoulé. Le chrono gagne toujours à la fin.",
    "Trop tard. On a failli appeler les secours.",
  ],
  cashSmall: [
    "Encaissé. La prudence, ce fléau.",
    "Tu repars avec {n} jetons et ta dignité, à peu près.",
    "{n} jetons. Petit joueur, mais joueur vivant.",
  ],
  cashBig: [
    "{n} jetons. Le bookmaker pleure, et c'est rare.",
    "{n} jetons. Sors par derrière, on ne sait jamais.",
    "Encaissé : {n} jetons. La maison te raye de sa liste de Noël.",
  ],
  cleared: "Tu as vidé la série. La maison ferme, tu as tout pris.",
  safe: "Palier franchi : {n} jetons sont à l'abri.",
  equal: "Égalité parfaite : la maison te l'accorde.",
  recordGroup: "Record du groupe. {old} est prié de rendre sa couronne.",
  recordFirst: "Premier record du groupe. Il ne tiendra pas longtemps.",
  recordSelf: "Record personnel. Tes parents seraient fiers, s'ils comprenaient.",
  chase: "À battre : {name}, {score}.",
  dailyDone: "Défi du jour joué. Reviens demain, la série change à 6 h.",
};

// ---------------------------------------------------------------------------
// Quiz

export const QUIZ = {
  prompts: {
    roast: "À qui est ce roast ?",
    titre: "Qui porte ce titre ?",
    top: "Laquelle a le plus de {stat} ?",
    proprio: "Dans quelle collection dort cette carte ?",
    photographe: "Qui a pris cette photo ?",
    type: "Quel est le type de cette carte ?",
    rarete: "Quelle est la rareté de cette carte ?",
    duel: "Un contre un : qui reste debout ?",
    robot: "Qui est le suspect ?",
  },
  clueLabels: {
    signalement: "Signalement",
    indices: "Pièces à conviction",
    titre: "Nom de code",
    roast: "Déposition",
    photo: "Photo du dossier",
  },
  signalement: "Type {type}, rareté {rarity}. Point fort : {stat}.",
  indices: "Repéré avec : {traits}.",
  verdicts: [
    { min: 1, text: "Sans faute. Le groupe n'a plus de secrets pour toi, et ça devrait l'inquiéter." },
    { min: 0.75, text: "Presque parfait. C'est louche : tu tiens des fiches ?" },
    { min: 0.5, text: "Correct. Tu écoutes parfois quand ils parlent." },
    { min: 0.25, text: "Tu connais tes potes comme on connaît ses voisins : de vue." },
    { min: 0, text: "Zéro pointé. Tu fais vraiment partie de ce groupe ?" },
  ],
  right: ["Exact.", "Bien vu.", "C'est ça.", "Dans le mille.", "Le dossier est bouclé."],
  wrong: ["Raté.", "Erreur judiciaire.", "Non.", "Faux témoignage.", "Mauvaise pioche."],
  timeout: "Trop lent.",
};

export function quizVerdict(ratio: number): string {
  return (QUIZ.verdicts.find((v) => ratio >= v.min) ?? QUIZ.verdicts[QUIZ.verdicts.length - 1]).text;
}

// ---------------------------------------------------------------------------
// Le Ring

export const RING = {
  formats: {
    types: {
      title: "Les {a} contre les {b}",
      hooks: [
        "Deux écoles, une seule sortie de secours.",
        "Vieille rancune entre familles. Les avocats sont dans la salle.",
        "Le règlement de comptes que personne n'avait demandé.",
      ],
    },
    ecuries: {
      title: "L'écurie de {a} contre l'écurie de {b}",
      hooks: [
        "Deux collections, un seul propriétaire qui dormira bien.",
        "Leurs propriétaires jurent qu'ils sont amis. On verra après le combat.",
        "Le perdant devra changer de groupe ou de cartes.",
      ],
    },
    duel: {
      title: "{a} contre {b}",
      hooks: [
        "Un contre un. Pas de témoin, enfin si, tout le groupe.",
        "Deux noms, un seul reste sur l'affiche.",
        "Le médecin du ring a déjà sorti le formulaire.",
      ],
    },
    melee: {
      title: "Mêlée générale",
      hooks: [
        "Six cartes tirées au sort. Personne n'a rien demandé.",
        "Le hasard a fait les équipes. Le hasard n'aime personne.",
        "Aucune logique, aucune pitié, des cotes quand même.",
      ],
    },
    generations: {
      title: "La vieille garde contre la relève",
      hooks: [
        "Les premières cartes du groupe contre les dernières arrivées.",
        "L'expérience contre la fraîcheur. L'une des deux va mal vieillir.",
      ],
    },
    seul: {
      title: "{a} face à la meute",
      hooks: [
        "Un nom sur l'affiche, deux dans le coin d'en face.",
        "Courage ou inconscience : le bookmaker a tranché, à toi de voir.",
        "Deux contre un. Personne n'a parlé de fair-play.",
      ],
    },
  },
  express: "Combat express",
  slot: "Combat du moment",
  closed: ["Les jeux sont faits.", "Rien ne va plus.", "Guichet fermé. Le bookmaker compte."],
  won: [
    "Ticket gagnant. Le bookmaker te paie en regardant ailleurs.",
    "Gagné. Ne le dis pas trop fort, les autres ont perdu.",
    "Encaissé. La chance sourit aux inconscients.",
  ],
  lost: [
    "Ticket perdant. Tu peux le garder en souvenir.",
    "Perdu. Le bookmaker te remercie pour ta contribution.",
    "Raté. Tes jetons reposent en paix.",
    "Perdu. C'était écrit, mais en tout petit.",
  ],
  noBet: "Tu n'avais rien misé. Courageux, mais pas téméraire.",
  slip: "Mise {stake} à ×{odds} : {gain} jetons si ça passe.",
  speakerWin: [
    "{winner} l'emporte. Les perdants sont priés de ne pas déchirer leur ticket sur la moquette.",
    "Victoire de {winner}. Le reste de la salle regarde ses chaussures.",
    "{winner} reste debout. C'est tout ce qu'on lui demandait.",
  ],
};

// ---------------------------------------------------------------------------
// L'Arène

export const ARENA = {
  draftTitle: "Choix {n} sur {total}",
  draftHint: "Une carte sur trois, parmi celles de tout le groupe. Pense aux types : chacun bat le suivant.",
  lineupHint: "Choisis tes trois titulaires. Les deux autres regardent depuis le banc.",
  wild: "Équipe sauvage",
  ghost: "Fantôme de {name}",
  ghostHint: "Une équipe draftée par {name}, qui n'est pas là pour la défendre.",
  win: ["Victoire. On change les draps du ring.", "Gagné. L'adversaire demande une rediffusion.", "Victoire. Propre, presque trop."],
  loss: ["Défaite. Le banc te regarde bizarrement.", "Perdu. C'était le plan, non ?", "Défaite. On a vu des enterrements plus gais."],
  done: [
    "Zéro victoire. L'Arène garde tes affaires.",
    "Une victoire. C'est mieux que rien, de peu.",
    "Deux victoires. Honorable, comme une troisième place.",
    "Trois victoires. Tu commences à faire peur.",
    "Quatre victoires. À une marche du sommet, là où on tombe de plus haut.",
    "Cinq victoires, sans-faute. L'Arène te doit des excuses et des jetons.",
  ],
  free: "Entrée offerte aujourd'hui",
  paid: "Entrée : {n} jetons",
  full: "Trois passages aujourd'hui. L'Arène ferme, reviens après 6 h.",
};

// ---------------------------------------------------------------------------
// Le Tournoi

export const TOURNAMENT = {
  defaultNames: [
    "Coupe du Canapé",
    "Trophée de la Dernière Bière",
    "Open du Balcon",
    "Grand Prix du Couloir",
    "Mémorial du Gobelet Perdu",
    "Coupe des Regrets",
    "Tournoi des Cinq Heures du Matin",
    "Challenge du Frigo Vide",
  ],
  modes: {
    loterie: { name: "Loterie", pitch: "Trois cartes tirées au sort pour chacun. Zéro mérite, que du destin." },
    draft: { name: "Draft", pitch: "Chacun choisit trois cartes parmi celles du groupe, en 75 secondes." },
    equipe: { name: "Mes cartes", pitch: "Chacun vient avec ses trois meilleures cartes. Les riches gagnent, comme d'habitude." },
  },
  rounds: { 4: ["Demi-finales", "Finale"], 8: ["Quarts de finale", "Demi-finales", "Finale"] } as Record<number, string[]>,
  bots: ["Le Videur", "DJ Fantôme", "La Tornade", "Monsieur Kebab", "Le Philosophe", "L'Invité Surprise", "Le Crooner", "La Fusée"],
  botSuffix: " (maison)",
  matchWin: [
    "{winner} envoie {loser} au vestiaire.",
    "{winner} passe. {loser} peut rallumer son téléphone.",
    "{loser} sort par la petite porte, {winner} par la grande.",
    "{winner} l'emporte. {loser} réclame la vidéo.",
  ],
  champion: [
    "{winner} remporte « {name} ». La coupe est imaginaire, la jalousie non.",
    "« {name} » : {winner} repart avec la cagnotte et aucun ami de plus.",
  ],
  youWon: "Tu remportes « {name} » et {n} jetons. La jalousie des autres est offerte.",
  cancelled: "Tournoi annulé, tout le monde est remboursé.",
  lobbyHint: "Les places vides sont prises par la maison au coup d'envoi.",
};

// ---------------------------------------------------------------------------
// Duels sur un téléphone

export const DUEL = {
  guest: "Invité·e",
  pli: {
    lead: "{name} ouvre",
    follow: "{name} répond",
    trick: "{name} prend le pli",
    tie: "Égalité : le pli reste à {name}, qui a ouvert.",
    win: ["{name} gagne {a} plis à {b}.", "{a} à {b} pour {name}. L'autre peut demander une revanche ou changer d'amis."],
  },
  flash: {
    rules: {
      type: "Tape quand tu vois un type {value}",
      rarity: "Tape quand la carte est {value} ou mieux",
      person: "Tape quand tu vois {value}",
      holo: "Tape quand la carte brille (holo)",
      stat: "Tape quand {stat} dépasse {value}",
    },
    early: "Faux départ de {name} : le point passe en face.",
    point: "Point pour {name}",
    win: ["{name} gagne {a} à {b}. Des réflexes de pickpocket.", "{a} à {b} pour {name}. En face, on dort."],
  },
};

// ---------------------------------------------------------------------------
// Mode apéro

export const APERO = {
  title: "Mode apéro",
  notice:
    "Réservé aux adultes. Une gorgée, c'est de ce que tu veux : l'eau et le soft comptent. On peut toujours passer son tour, et personne ne prend le volant après.",
  confirm: "On est entre adultes, activer",
  hlLost: "Raté : une gorgée.",
  hlBig: "Belle série : tu distribues 3 gorgées.",
  quiz: "{n} : autant de gorgées, trois au maximum.",
  betLost: "Pari perdu : une gorgée pour faire passer.",
  betWon: "Gros coup : tu distribues 2 gorgées.",
  duel: "{loser} prend 2 gorgées.",
  duelDraw: "Égalité : tout le monde trinque.",
  arenaLoss: "Défaite : une gorgée.",
  tournamentOut: "Élimination : 2 gorgées. La personne qui gagne le tournoi en distribuera 3.",
  water: "{name} passe à l'eau pour {n} tours. Décision médicale de la maison.",
  pass: "Je passe",
};

// ---------------------------------------------------------------------------
// La Tournée

export type TourneeRule = {
  id: string;
  title: string;
  /** {joueur} = la personne qui a pioché, {carte} = la personne sur la carte, {n} = « 2 gorgées ». */
  text: string;
  /** Tirage complémentaire à insérer dans le texte. */
  draw?: "categorie" | "accusation" | "hasard";
};

export const TOURNEE_RULES: Record<CardType, TourneeRule[]> = {
  Ambianceur: [
    { id: "sante", title: "Santé générale", text: "Tout le monde lève son verre à {carte}. Une gorgée chacun." },
    { id: "toast", title: "Le toast", text: "{joueur} porte un toast de dix secondes à la gloire de {carte}. Si la table n'applaudit pas, {n}." },
    { id: "chef", title: "Chef d'orchestre", text: "{joueur} lance un geste. La dernière personne à l'imiter prend {n}." },
  ],
  Chill: [
    { id: "canape", title: "Monarchie du canapé", text: "{joueur} distribue {n} comme bon lui semble, sans se lever." },
    { id: "statue", title: "Statue", text: "Plus personne ne bouge. La première personne qui rit ou qui bouge prend {n}." },
    { id: "pause", title: "Pause syndicale", text: "{joueur} est intouchable jusqu'à son prochain tour. Les gorgées qu'on lui destine repartent à l'envoyeur." },
  ],
  Stratège: [
    { id: "loi", title: "Nouvelle loi", text: "{joueur} invente une règle. Elle tient jusqu'au prochain Stratège. Chaque infraction : une gorgée." },
    {
      id: "proces",
      title: "Procès express",
      text: "{carte} passe en jugement pour « {tirage} ». La table vote à main levée. Coupable : {n} pour {carte}, ou pour la personne qui prend sa défense en son absence. Acquittement : c'est {joueur} qui paie, pour dénonciation calomnieuse.",
      draw: "accusation",
    },
    { id: "plan", title: "Plan en trois étapes", text: "{joueur} désigne trois personnes : la première prend 1 gorgée, la deuxième 2, la troisième 3." },
  ],
  Chaos: [
    { id: "sort", title: "Coup du sort", text: "La carte a choisi : {tirage} prend {n}. C'est injuste, c'est le Chaos.", draw: "hasard" },
    { id: "lave", title: "Le sol est de la lave", text: "La dernière personne à décoller les pieds du sol prend {n}." },
    { id: "doigt", title: "Vote à bulletin pointé", text: "À trois, tout le monde pointe quelqu'un. La personne la plus pointée prend {n}. En cas d'égalité, les égalités trinquent." },
    { id: "sens", title: "Demi-tour", text: "Le sens du jeu s'inverse. La personne qui allait jouer prend 1 gorgée de consolation." },
  ],
  Danseur: [
    { id: "debout", title: "Dernier debout", text: "Tout le monde se lève. La dernière personne debout prend {n}." },
    { id: "pas", title: "Le pas signature", text: "{joueur} montre un pas de danse. Chacun le refait, dans l'ordre. La table désigne le moins convaincant : {n}." },
    { id: "mime", title: "Blind test muet", text: "{joueur} mime une chanson sans un son. Trouvée en vingt secondes : {joueur} distribue {n}. Sinon, c'est pour sa pomme." },
  ],
  Charmeur: [
    { id: "binome", title: "Binôme", text: "{joueur} choisit son binôme. Quand l'un boit, l'autre aussi, jusqu'au prochain Charmeur." },
    { id: "compliment", title: "Compliment sincère", text: "{joueur} fait un compliment sincère à la personne de son choix. Si elle rit, elle prend {n}. Si elle reste de marbre, c'est {joueur}." },
    { id: "regard", title: "Duel de regards", text: "{joueur} défie quelqu'un du regard. La première personne qui cligne ou qui rit prend {n}." },
  ],
  Gourmand: [
    { id: "categorie", title: "Catégorie", text: "Thème : {tirage}. Chacun son tour en partant de {joueur}. La première personne qui sèche ou qui répète prend {n}.", draw: "categorie" },
    { id: "part", title: "Dernière part", text: "La dernière personne à avoir mangé quelque chose prend {n}. En cas de doute, c'est {joueur}." },
    { id: "addition", title: "L'addition", text: "{joueur} règle l'addition : {n}. C'est comme ça, il fallait bien que quelqu'un paie." },
  ],
  Nocturne: [
    { id: "jamais", title: "Je n'ai jamais", text: "{joueur} complète « Je n'ai jamais… ». Celles et ceux qui l'ont déjà fait prennent une gorgée." },
    { id: "couvrefeu", title: "Couvre-feu", text: "Jusqu'au prochain Nocturne, la première personne qui regarde son téléphone prend {n}. Tenir le téléphone du jeu ne compte pas, mais ça n'innocente personne." },
    { id: "temoin", title: "Témoin de la nuit", text: "{joueur} raconte en une phrase le pire souvenir de soirée du groupe. Si quelqu'un conteste la version officielle, les deux prennent une gorgée." },
  ],
};

export const TOURNEE = {
  setupTitle: "Qui est à table ?",
  setupHint: "Deux personnes au minimum. Le téléphone passe de main en main, ou reste au milieu de la table.",
  drawn: "{joueur} pioche",
  /** La personne de la carte est à table : être tiré au sort rapporte, ça ne punit pas. */
  royalties: "{carte} est à table et touche ses droits à l'image : une gorgée à distribuer.",
  /** Carte Légendaire ou Mythique. */
  joker: "Carte {rarity} : {joueur} gagne un joker, qui annule une gorgée au choix, à tout moment.",
  holo: "Carte holo : la règle compte double pour la personne à gauche de {joueur}.",
  tally: "Qui a trinqué ?",
  next: "Carte suivante",
  end: "Fin de tournée",
  recap: "Addition de la table",
  recapNone: "Personne n'a rien pris. Soit vous trichez, soit vous êtes sages. On ne juge pas.",
  soft: "Version sans alcool : une gorgée devient un point de gage. Le plus gros total paie sa tournée de sodas.",
};

export const CATEGORIES = [
  "ce qu'on trouve dans un kebab",
  "excuses pour quitter une soirée",
  "choses qu'on regrette le lendemain",
  "objets retrouvés sous un canapé",
  "trucs qu'on perd en soirée",
  "snacks de station-service",
  "chansons qu'on connaît par cœur malgré nous",
  "phrases de quelqu'un qui « gère »",
  "prénoms de DJ",
  "mensonges qu'on raconte au chauffeur",
  "plats commandés à 4 h du matin",
  "raisons d'annuler un brunch",
  "choses à ne jamais dire à un videur",
  "applications ouvertes après minuit",
  "cadeaux achetés à la dernière minute",
  "promesses faites un 1er janvier",
];

/** Chefs d'accusation du procès express : absurdes, et toujours sur ce que les gens font, jamais sur ce qu'ils sont. */
export const ACCUSATIONS = [
  "avoir lancé un débat sur le pain au chocolat à 4 h du matin",
  "abandon de chaussures sur la voie publique",
  "tentative de karaoké avec préméditation",
  "détournement de playlist en bande organisée",
  "avoir dit « dernière et j'y vais » onze fois de suite",
  "port de lunettes de soleil en intérieur sans motif valable",
  "recel de briquets",
  "exercice illégal du métier de DJ",
  "faux et usage de faux : « je gère »",
  "non-assistance à playlist en danger",
  "homicide involontaire d'une plante verte",
  "disparition inquiétante entre 2 h et 4 h",
  "story publiée avec circonstances aggravantes",
  "usurpation d'identité auprès du videur",
  "vol de frites dans l'assiette d'autrui",
  "outrage à chauffeur",
  "refus d'obtempérer face à un verre d'eau",
  "discours non sollicité sur la crypto",
  "association de malfaiteurs en vue de commander des pizzas",
  "trouble à l'ordre public par imitation",
  "avoir promis des crêpes et n'avoir rien livré",
  "abus de confiance : « on se lève tôt demain »",
  "tapage nocturne en réunion, avec enceinte portable",
  "entrave à la circulation du couloir",
  "message vocal de sept minutes",
  "tentative d'évasion sans dire au revoir",
  "occupation illégale du canapé",
  "délit de fuite devant la vaisselle",
  "blanchiment de bouteilles vides derrière le rideau",
  "escroquerie au « j'arrive dans cinq minutes »",
  "dégradation volontaire d'une chorégraphie",
  "détention de snacks non déclarés",
  "mise en danger d'autrui par blague répétée",
  "provocation à la danse sur une table",
  "avoir applaudi à l'atterrissage",
  "conduite d'un caddie sans permis",
  "témoignage contradictoire sur l'heure du coucher",
  "prise d'otage d'une enceinte Bluetooth",
  "obstruction de frigo",
  "récidive de « promis, je rembourse »",
];

// ---------------------------------------------------------------------------
// Journal de la salle et fil du groupe

export const JOURNAL = {
  hlCash: "{name} encaisse {n} jetons au Quitte ou double, série de {s}.",
  hlLost: "{name} tombe à {s} au Quitte ou double. La cagnotte n'a pas survécu.",
  hlRecord: "{name} bat le record du groupe au Quitte ou double : {s}.",
  quizPerfect: "{name} réussit un sans-faute au {game}.",
  quiz: "{name} marque {n} points au {game}.",
  betPlaced: "{name} mise {n} jetons sur {side}.",
  betWon: "{name} empoche {n} jetons sur {side}, à ×{odds}.",
  betLost: "{name} laisse {n} jetons au bookmaker. Une pensée pour sa cagnotte.",
  express: "{name} lance un combat express : {title}.",
  arena: "{name} sort de l'Arène avec {w}.",
  arenaPerfect: "{name} réussit le sans-faute à l'Arène : cinq victoires.",
  tournamentOpen: "{name} ouvre le tournoi « {t} ». Les inscriptions sont ouvertes.",
  tournamentWon: "{name} remporte « {t} » et {n} jetons.",
  tournamentBot: "La maison remporte « {t} ». Personne n'est fier.",
  duel: "{a} bat {b} : {x} à {y} ({game}).",
  duelDraw: "{a} et {b} se quittent sur une égalité ({game}).",
  loyalty: "{name} a rempli sa carte de fidélité. La maison offre {n} jetons, à contrecœur.",
  dailyWinner: "{name} remporte le défi d'hier avec une série de {s} : {n} jetons.",
};

export const FEED = {
  hlRecord: "🎰 {name} bat le record du groupe au Quitte ou double : série de {s}.",
  betJackpot: "💸 {name} gagne {n} jetons au Ring sur une cote à ×{odds}. Le bookmaker demande une enquête.",
  arenaPerfect: "🏟️ {name} sort invaincu de l'Arène : cinq victoires sur cinq.",
  tournamentWon: "🏆 {name} remporte le tournoi « {t} » et {n} jetons.",
  dailyWinner: "🥇 {name} remporte le défi du jour d'hier (série de {s}) : +{n} jetons.",
};
