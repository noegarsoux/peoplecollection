// Textes de secours, utilisés quand un texte du modèle manque ou ne passe pas le filtre.

import type { AbilityKind, CardType } from "../../lib/game.ts";
import type { RefusalCategory } from "./schema.ts";

type FallbackSet = {
  title: string;
  flavor: string;
  lore: string;
  quote: string;
  weakness: string;
  abilities: [
    { name: string; description: string; kind: AbilityKind },
    { name: string; description: string; kind: AbilityKind },
  ];
};

export const FALLBACK_TEXT: Record<CardType, FallbackSet> = {
  Ambianceur: {
    title: "Étincelle de la Soirée",
    flavor: "Là où cette carte passe, le volume monte tout seul.",
    lore: "On raconte qu'une enceinte éteinte s'est rallumée à son arrivée. Les voisins confirment.",
    quote: "Allez, encore une dernière !",
    weakness: "Les soirées qui finissent tôt",
    abilities: [
      { name: "Montée du Refrain", description: "Frappe pile quand tout le monde chante.", kind: "frappe" },
      { name: "Tous sur la Piste", description: "Personne ne reste assis, l'équipe cogne plus fort.", kind: "boost" },
    ],
  },
  Chill: {
    title: "Légende du Canapé",
    flavor: "Rien ne presse. Vraiment rien.",
    lore: "On raconte que le canapé a gardé sa forme. Depuis, nul n'ose s'y asseoir sans demander.",
    quote: "On est bien, là, non ?",
    weakness: "Devoir se lever",
    abilities: [
      { name: "Coussin Bien Placé", description: "Un lancer mou mais d'une précision redoutable.", kind: "frappe" },
      { name: "Plaid Impénétrable", description: "Toute l'équipe s'emmitoufle et encaisse.", kind: "bouclier" },
    ],
  },
  Stratège: {
    title: "Cerveau de la Bande",
    flavor: "Avait prévu ce coup trois tours à l'avance.",
    lore: "On raconte que son plan de table a évité trois disputes et lancé deux amitiés.",
    quote: "Attendez, j'explique les règles.",
    weakness: "Les règles expliquées trop vite",
    abilities: [
      { name: "Coup Calculé", description: "Frappe exactement là où c'était prévu.", kind: "frappe" },
      { name: "Plan en Trois Étapes", description: "L'équipe suit le plan et frappe plus fort.", kind: "boost" },
    ],
  },
  Chaos: {
    title: "Menace Imprévisible",
    flavor: "Personne ne sait ce qui va se passer, cette carte non plus.",
    lore: "On raconte que la soirée était calme jusqu'à 22 h 14. Ensuite, les récits divergent.",
    quote: "Faites-moi confiance.",
    weakness: "Les plans bien rangés",
    abilities: [
      { name: "Geste Incontrôlé", description: "Ça part dans tous les sens, mais ça touche.", kind: "frappe" },
      { name: "Idée de Génie Douteuse", description: "L'adversaire en reste bouche bée un tour.", kind: "etourdir" },
    ],
  },
  Danseur: {
    title: "Tornade de la Piste",
    flavor: "Toujours un temps d'avance sur la musique.",
    lore: "On raconte que le parquet garde la trace de ses pas. Le propriétaire aussi s'en souvient.",
    quote: "C'est ma chanson !",
    weakness: "Les slows",
    abilities: [
      { name: "Pas Chassé Surprise", description: "Un déplacement latéral que personne n'a vu venir.", kind: "frappe" },
      { name: "Tourbillon Général", description: "Toute l'équipe adverse prend le rythme de plein fouet.", kind: "zone" },
    ],
  },
  Charmeur: {
    title: "Pro de la Pose",
    flavor: "Savait exactement où était l'objectif.",
    lore: "On raconte que l'appareil photo s'est déclenché tout seul, par politesse.",
    quote: "Attends, refais-la, j'étais de profil.",
    weakness: "Les photos prises par surprise",
    abilities: [
      { name: "Clin d'Œil Calculé", description: "Capte l'attention et repart avec un peu d'énergie.", kind: "drain" },
      { name: "Entrée Remarquée", description: "Tout le monde se retourne, l'adversaire perd le fil.", kind: "etourdir" },
    ],
  },
  Gourmand: {
    title: "Gardien du Buffet",
    flavor: "A repéré les meilleurs plats avant tout le monde.",
    lore: "On raconte que le dernier morceau de pizza a disparu sans témoin. L'enquête piétine.",
    quote: "Quelqu'un finit ça ?",
    weakness: "Le dernier morceau de pizza",
    abilities: [
      { name: "Lancer de Chips", description: "Croustillant, salé et étonnamment précis.", kind: "frappe" },
      { name: "Pause Goûter", description: "Un petit quelque chose et ça repart.", kind: "soin" },
    ],
  },
  Nocturne: {
    title: "Ombre de Fin de Soirée",
    flavor: "On l'aperçoit surtout quand les lumières baissent.",
    lore: "On raconte qu'à l'heure où tout le monde bâille, cette carte commence à peine sa soirée.",
    quote: "La nuit est encore jeune.",
    weakness: "Les réveils avant midi",
    abilities: [
      { name: "Apparition Tardive", description: "Surgit quand plus personne ne s'y attend.", kind: "frappe" },
      { name: "Lumières Tamisées", description: "L'équipe se fond dans le décor et encaisse mieux.", kind: "bouclier" },
    ],
  },
};

export const REFUSAL_MESSAGE: Record<Exclude<RefusalCategory, "aucune">, string> = {
  pas_d_humain: "Je ne vois personne sur cette photo. Vise un pote et réessaie !",
  ecran: "Il faut la personne en vrai, pas un écran ni une affiche. Va la chercher !",
  illisible: "La photo est trop floue ou trop sombre pour en faire une carte. Rapproche-toi de la lumière et réessaie.",
  mineur: "Les cartes sont réservées aux adultes. Cette photo ne peut pas devenir une carte.",
  nudite: "Cette photo est un peu trop intime pour devenir une carte. Essaie avec une autre.",
  detresse: "Ce n'est pas le bon moment pour une carte. Prends plutôt soin de cette personne, la photo attendra.",
};
