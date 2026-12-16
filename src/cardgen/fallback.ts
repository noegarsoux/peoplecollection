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
    title: "Nuisance Sonore Officielle",
    flavor: "Les voisins connaissent déjà cette carte. Leur avocat aussi.",
    lore: "On raconte que l'enceinte a demandé grâce vers 3 h. Requête rejetée. Le syndic prépare un dossier.",
    quote: "Allez, une dernière. Comme les six d'avant.",
    weakness: "Un voisin avec le numéro de la police",
    abilities: [
      { name: "Refrain Hurlé Faux", description: "Techniquement une agression sonore. Juridiquement aussi.", kind: "frappe" },
      { name: "Tous sur la Piste", description: "Personne n'a le choix, l'équipe cogne plus fort.", kind: "boost" },
    ],
  },
  Chill: {
    title: "Scène de Crime du Canapé",
    flavor: "Aucun signe de vie depuis 22 h. Personne n'a vérifié.",
    lore: "On raconte que le canapé a gardé l'empreinte. Les experts hésitent entre une sieste et une pièce à conviction.",
    quote: "Je bouge pas. Enterrez-moi ici.",
    weakness: "Devoir se lever, un jour",
    abilities: [
      { name: "Coussin en Pleine Tête", description: "Un lancer mou, une rancune durable.", kind: "frappe" },
      { name: "Plaid Linceul", description: "Toute l'équipe s'enroule dedans et encaisse.", kind: "bouclier" },
    ],
  },
  Stratège: {
    title: "Cerveau de l'Opération Ratée",
    flavor: "Avait un plan. C'est bien ça le problème.",
    lore: "On raconte que son explication des règles a duré plus longtemps que la partie, et que deux amitiés n'y ont pas survécu.",
    quote: "Faites-moi confiance, j'ai lu les règles.",
    weakness: "La réalité",
    abilities: [
      { name: "Coup Prémédité", description: "Les juges retiendront la préméditation.", kind: "frappe" },
      { name: "Plan Sans Plan B", description: "L'équipe suit le plan. Elle n'aurait pas dû, mais ça cogne.", kind: "boost" },
    ],
  },
  Chaos: {
    title: "Cause Probable de l'Incendie",
    flavor: "L'assurance a demandé à ne plus être contactée.",
    lore: "Selon le rapport, la soirée était calme jusqu'à 22 h 14. Ensuite les témoignages divergent et le plafond aussi.",
    quote: "Tenez-moi ça, je reviens.",
    weakness: "Les conséquences",
    abilities: [
      { name: "Geste Regrettable", description: "Ça part dans tous les sens et ça finit au constat.", kind: "frappe" },
      { name: "Idée de Merde Géniale", description: "L'adversaire reste figé un tour, par sidération.", kind: "etourdir" },
    ],
  },
  Danseur: {
    title: "Danger Public du Dancefloor",
    flavor: "Chaque mouvement est une menace pour les verres alentour.",
    lore: "On raconte que la piste s'est vidée d'un coup. Pas par admiration : par instinct de survie.",
    quote: "Reculez, c'est ma chanson.",
    weakness: "Les vidéos du lendemain",
    abilities: [
      { name: "Coude Involontaire", description: "Officiellement un pas de danse. Officieusement une plainte.", kind: "frappe" },
      { name: "Tourbillon de Dégâts", description: "Toute l'équipe adverse est dans le rayon d'action.", kind: "zone" },
    ],
  },
  Charmeur: {
    title: "Mise en Scène Préméditée",
    flavor: "Quarante prises pour celle-ci. Les trente-neuf autres ont été détruites.",
    lore: "On raconte que la pose a tenu si longtemps que la soirée a continué autour, comme autour d'un meuble.",
    quote: "Refais-la. Et cette fois, fais un effort.",
    weakness: "Une photo prise par surprise",
    abilities: [
      { name: "Regard Caméra", description: "Vole l'attention, et un peu d'énergie au passage.", kind: "drain" },
      { name: "Entrée Calculée", description: "Tout le monde se retourne. L'adversaire en oublie son tour.", kind: "etourdir" },
    ],
  },
  Gourmand: {
    title: "Fossoyeur du Buffet",
    flavor: "Les plats sont partis en paix. Rapidement, surtout.",
    lore: "On raconte que la dernière part de pizza a disparu sans témoin. L'enquête est close, faute de survivants.",
    quote: "Quelqu'un finit ça ? Trop tard.",
    weakness: "Un buffet déjà vide",
    abilities: [
      { name: "Lancer de Chips", description: "Croustillant, salé, et sans le moindre remords.", kind: "frappe" },
      { name: "Dernier Repas", description: "Un petit quelque chose avant la fin, et ça repart.", kind: "soin" },
    ],
  },
  Nocturne: {
    title: "Dernier Témoin de l'After",
    flavor: "Encore debout à l'heure où les regrets se lèvent.",
    lore: "On raconte que cette carte a vu le soleil se lever sur les décombres. Elle a tout vu. Elle ne dira rien, contre rémunération.",
    quote: "J'ai vu pire. C'était moi.",
    weakness: "Le lendemain matin",
    abilities: [
      { name: "Apparition de 5 h", description: "Surgit quand tout le monde espérait que c'était fini.", kind: "frappe" },
      { name: "Lumières Éteintes", description: "Pas de lumière, pas de preuves : l'équipe encaisse mieux.", kind: "bouclier" },
    ],
  },
};

export const REFUSAL_MESSAGE: Record<Exclude<RefusalCategory, "aucune">, string> = {
  pas_d_humain: "Aucun être humain là-dedans. Même tes potes les plus discrets laissent plus de traces. Réessaie.",
  ecran: "Bien tenté. C'est une photo d'écran ou d'une image, pas une vraie personne en face de toi. Capture annulée, va la chercher en vrai.",
  illisible: "Photo trop floue ou trop sombre : on dirait une pièce à conviction refusée par le tribunal. Recommence.",
  mineur: "Les cartes sont réservées aux adultes. Cette photo ne peut pas devenir une carte.",
  nudite: "Cette photo est trop intime pour devenir une carte. Essaie avec une autre.",
  detresse: "Ce n'est pas le bon moment pour une carte. Prends plutôt soin de cette personne, la photo attendra.",
};
