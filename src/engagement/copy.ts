/**
 * Tous les textes de la couche d'engagement, ton humour noir assumé.
 *
 * Garde-fous (mêmes que la génération des cartes) : on rit de la mort, de la nuit, de l'obsession
 * du jeu, des situations et de la chasse elle-même. Jamais du physique, de l'origine, de la religion,
 * du handicap, de la sexualité ou du genre de quelqu'un, et jamais pour humilier la personne photographiée.
 *
 * `{a}`, `{b}`, `{n}`… sont remplacés par `fill()`. Plusieurs variantes par message : `pick()` en tire
 * une de façon déterministe pour qu'une même notification ne change pas d'un rechargement à l'autre.
 */
import { RARITIES } from "../../lib/game";

export const COPY = {
  // --- Captures -----------------------------------------------------------------
  captureToi: [
    "{a} t'a capturé·e. Ta carte : « {t} ». Ton âme appartient désormais à quelqu'un d'autre.",
    "{a} vient de te mettre en carte. « {t} ». C'est comme une pierre tombale, mais en plus collectionnable.",
    "Tu existes maintenant en carte chez {a} : « {t} ». L'immortalité, version format poche.",
  ],
  decouverte: [
    "Premier·e à capturer {b}. Tu as découvert une espèce. Personne ne t'a demandé, mais bravo.",
    "{b} n'était dans aucun Potédex. C'est réglé. Tu gagnes {n} jetons et une légère culpabilité.",
  ],
  rafale: [
    "Rafale x{n} ! Tu enchaînes les gens comme un tueur en série enchaîne les alibis. +{c} jetons.",
    "Rafale x{n}. La soirée tombe, toi tu ramasses. +{c} jetons.",
    "Rafale x{n}. Personne n'est à l'abri, surtout pas les gens qui sont venus « juste pour un verre ». +{c} jetons.",
  ],

  // --- Inconnu·es ----------------------------------------------------------------
  culot: [
    "Un·e inconnu·e a dit oui. +{c} jetons de culot. Ta mère t'avait dit de ne pas parler aux inconnus, regarde-toi maintenant.",
    "Tu as abordé un·e parfait·e inconnu·e et il ou elle a accepté. +{c} jetons de culot. Les tueurs en série commencent pareil, mais toi tu es gentil·le.",
  ],
  rueNouvelle: [
    "Nouvelle case au dex de la rue : {b}. +{c} jetons. L'humanité est un zoo et tu fais l'inventaire.",
    "{b} ajouté·e au dex de la rue. +{c} jetons. Encore {n} cases avant de pouvoir dire que tu as tout vu.",
  ],
  rueLigne: [
    `Tous les {b} du dex de la rue, de « ${RARITIES[0].label} » à « ${RARITIES[RARITIES.length - 1].label} ». +{c} jetons. Darwin aurait pleuré.`,
  ],
  rueRien:
    "Carte enregistrée, mais une tête d'inconnu·e gardée sans son accord ne rapporte rien à la chasse. La prochaine fois, demande-lui : un oui, et c'est le bonus culot.",
  votesInconnu: "Inconnu·e photographié·e sans son accord : pas de votes sur cette carte.",

  // --- Potédex ------------------------------------------------------------------
  potedexPalier: [
    "Potédex à {n} % ! +{c} jetons. Tu connais maintenant plus de monde que ton futur enterrement.",
    "{n} % du groupe en carte. +{c} jetons. Tes potes ne sont plus des amis, ce sont des actifs.",
  ],
  potedexComplet: [
    "{a} a complété le Potédex du groupe. Plus personne n'est en sécurité.",
    "{a} possède désormais tout le monde. Juridiquement, c'est flou. Moralement, aussi.",
  ],
  derniere: [
    "Il ne te manque plus que {b}. Une seule personne entre toi et la gloire. Elle ne le sait pas encore.",
    "Plus que {b} à capturer. Tu vas devoir lui parler. Courage.",
  ],
  depasse: [
    "{a} vient de te dépasser au Potédex ({x} contre {y}). Tu peux pleurer, ou sortir ton téléphone.",
    "{a} : {x} personnes. Toi : {y}. Ton héritage s'effrite en direct.",
    "{a} t'a doublé·e au Potédex. Dans 100 ans on sera tous morts, mais {a} aura plus de cartes.",
  ],

  // --- Avis de recherche du jour ----------------------------------------------------
  wantedTitre: [
    "Recherché·e mort·e ou vif·ve. Vif·ve de préférence, les morts sourient mal en photo.",
    "Vu·e pour la dernière fois en train de dire « je reste pas tard ».",
    "Dangereux·se, imprévisible, probablement au bar.",
    "Signalement : a disparu de tous les Potédex. La famille s'inquiète un peu. Les chasseurs, beaucoup.",
  ],
  wantedGagne: [
    "Prime encaissée sur {b} : +{c} jetons. Le crime paie, surtout quand il est consenti.",
    "{b} est tombé·e. +{c} jetons pour toi. On prévient la famille ?",
  ],
  wantedDeuxieme: [
    "Deuxième sur {b}. +{c} jetons. Le cadavre était encore tiède.",
  ],
  wantedTrop: [
    "{b} a déjà été pris·e deux fois aujourd'hui. Trop tard pour la prime, mais la carte reste à toi.",
  ],
  cavale: [
    "Tu as échappé à l'avis de recherche d'hier. Prime de cavale : +{c} jetons. Tu vis dans la peur, mais riche.",
    "Une journée entière sans te faire capturer malgré la prime. +{c} jetons. Pablo Escobar serait fier.",
  ],

  // --- Primes posées par les joueurs -------------------------------------------------
  primeSurToi: [
    "{a} a mis ta tête à prix : {c} jetons. Motif : « {m} ». Tu peux dire non à la photo, mais tu ne pourras plus dormir tranquille.",
    "Contrat sur ta tête : {c} jetons, posé par {a}. Motif : « {m} ». Profite de tes dernières heures de liberté.",
  ],
  primeFeed: [
    "Avis de recherche : {b}. Prime : {c} jetons. Motif : « {m} ». Commanditaire : {a}.",
  ],
  primeGagnee: [
    "Contrat rempli sur {b} : +{c} jetons. Le commanditaire te remercie. La victime aussi, elle a une carte.",
  ],
  primeFeedGagnee: [
    "{a} a rempli le contrat sur {b} et empoche {c} jetons. Repose en paix, {b} (tu vas très bien).",
  ],
  primeExpiree: [
    "Ton contrat sur {b} a expiré. Remboursé : {c} jetons. Ta cible court toujours, et elle le sait.",
  ],
  primeCavale: [
    "Personne n'a rempli le contrat sur ta tête. Prime de cavale : +{c} jetons. Les tueurs à gages de ce groupe sont nuls.",
  ],

  // --- Drôlerie ----------------------------------------------------------------
  drolePalier: [
    "Ta photo de {b} atteint « {l} » ({n} points de drôlerie). +{c} jetons. Le groupe meurt de rire (au sens figuré, pour l'instant).",
    "« {l} » pour ta photo de {b}. +{c} jetons. Quand tu mourras, on projettera celle-là.",
  ],
  droleStar: [
    "Ta carte « {t} » fait rire tout le groupe. +{c} jetons pour la star. Tu fais rire tout le groupe sans lever le petit doigt. Le talent, ça ne s’explique pas.",
  ],
  photoSemaine: [
    "Photo de la semaine : « {t} » ({b}), prise par {a}. {n} points de drôlerie. +{c} jetons. Encadrez-la, on la ressortira aux funérailles.",
  ],

  // --- Séries -----------------------------------------------------------------------
  seriePalier: [
    "Série de chasse : {n} jours ! +{c} jetons. Tu as une vie sociale, ou plutôt la vie sociale des autres.",
    "{n} jours d'affilée à capturer des gens. +{c} jetons. On dirait une addiction. C'en est une.",
  ],
  serieDanger: [
    "Ta série de {n} jours meurt à 6h. Comme le lait. Et un jour, toi.",
    "Plus que quelques heures pour sauver ta série de {n} jours. Personne ne viendra la sauver à ta place.",
    "Ta série de {n} jours agonise. Une photo suffit à la réanimer. Pas de pression. (Énormément de pression.)",
  ],
  serieMorte: [
    "Ta série de chasse de {n} jours est morte. Elle aurait voulu que tu continues.",
  ],

  // --- Récap ------------------------------------------------------------------------
  recapPret: [
    "Le récap de la soirée est prêt. Les preuves sont accablantes.",
    "Récap de soirée disponible. Tout ce que tu as oublié, le groupe l'a en carte.",
  ],
  awards: {
    tueur: { emoji: "🔪", title: "Tueur·se en série", lines: ["{n} captures. La police a été prévenue.", "{n} victimes cette nuit. Aucune n'a porté plainte."] },
    traque: { emoji: "🎯", title: "Personne la plus traquée", lines: ["Capturé·e {n} fois. Même le fisc est moins insistant.", "{n} cartes en une soirée. Témoin protégé, demande refusée."] },
    drole: { emoji: "💀", title: "Photo la plus drôle", lines: ["« {t} » — {n} points de drôlerie. Mort·e de rire, au sens propre bientôt."] },
    premier: { emoji: "🩸", title: "Premier sang", lines: ["Première capture à {h}. Il ou elle n'a même pas attendu le premier verre."] },
    dernier: { emoji: "🕯️", title: "Dernier·e survivant·e", lines: ["Capture à {h}. À cette heure-là, on ne photographie plus, on témoigne."] },
    chance: { emoji: "🍀", title: "Pacte avec le diable", lines: ["A sorti une carte {r}. On ne veut pas savoir ce qu'il ou elle a donné en échange."] },
    primes: { emoji: "💰", title: "Chasseur·se de primes", lines: ["{n} jetons de primes. Le sang a une odeur d'argent."] },
    rafale: { emoji: "⚡", title: "Rafale de la nuit", lines: ["Rafale x{n}. Il ou elle ne prenait plus de photos, il ou elle moissonnait."] },
  },
  recapVide: [
    "Aucune capture cette nuit. Soit vous étiez sages, soit vous êtes tous morts. Dans les deux cas, c'est triste.",
  ],
  recapTitre: ["Rapport d'autopsie de la soirée", "Procès-verbal de la nuit", "Ce qui s'est passé (les preuves)"],

  // --- Rappels de consentement (sur le même ton, mais sans ambiguïté) --------------------
  consentement:
    "Une capture ne compte que si la personne est d'accord. Un refus, c'est la cavale qui continue : on ne force personne et on ne photographie pas les gens à leur insu.",
};

/** Petit hash stable (FNV-1a) pour tirer une variante. */
export function hashStr(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function pick<T>(list: readonly T[], seed: string): T {
  return list[hashStr(seed) % list.length];
}

export function fill(tpl: string, vars: Record<string, string | number>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] === undefined ? `{${k}}` : String(vars[k])));
}

export const say = (list: readonly string[], seed: string, vars: Record<string, string | number> = {}) => fill(pick(list, seed), vars);
