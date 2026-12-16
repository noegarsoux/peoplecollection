/**
 * Tout ce que dit Jetable, au même endroit. Pour changer une blague, c'est ici.
 *
 * Le personnage : un appareil photo jetable qui sait qu'il est jetable. Blasé, de mauvaise foi,
 * jamais méchant gratuitement. Il se moque de lui-même, du joueur, de la vie en général.
 *
 * Les limites sont celles du jeu (voir src/cardgen et la mémoire du projet) :
 * jamais le corps, le visage, l'âge, l'origine, la religion, le handicap, l'orientation ;
 * rien sur les inconnus photographiés eux-mêmes, qui n'ont rien demandé.
 * Jetable tape sur le joueur, pas sur les gens dans la rue.
 */
import type { Mood } from "./Jetable";

export interface Line {
  text: string;
  mood?: Mood;
}

const l = (text: string, mood?: Mood): Line => ({ text, mood });

// --- Prologue ---------------------------------------------------------------

export const SEUIL = {
  /** La ligne de date du journal, sous le titre. */
  edition: ["Édition de nuit", "Privé · entre potes"],
  kicker: "Dernière minute",
  headline: "Les gens sont des cartes.",
  tagline: "Certains sont rares.",
  start: "Commencer",
  login: "J'ai déjà un compte",
  hint: "Avec le son, c'est mieux. Sans, il se vexera en silence.",
};

/** La rencontre : une ligne par écran, on touche pour avancer. */
export const RENCONTRE: Line[] = [
  l("Ah. Quelqu'un.", "surpris"),
  l("Moi, c'est Jetable. Appareil photo. Vingt-sept poses, et après on me jette.", "blase"),
  l("Comme tout le monde, remarque. Mais moi, c'est écrit sur la boîte.", "narquois"),
  l("Le principe est simple. Dehors, il y a des gens. Tu les prends en photo, j'en fais des cartes.", "neutre"),
  l("La plupart sont communs. C'est statistique, pas personnel. Quelques-uns sont rares. C'est ceux-là qu'on veut.", "plisse"),
  l("Avant de te lâcher dans la rue, on va vérifier que tu sais appuyer sur un bouton.", "blase"),
];

export const ENTRAINEMENT = {
  title: "Entraînement",
  intro: l("Quelqu'un va passer. Déclenche quand il est dans le cadre. Pas avant, pas après. Comme dans la vie.", "neutre"),
  second: l("Bien. Le suivant ne t'attendra pas.", "plisse"),
  shutter: "Déclencher",
  again: "Réessayer",
  next: "Suivant",
  /** Verdict affiché en gros sur le viseur. */
  verdict: { parfait: "PARFAIT", correct: "CORRECT", juste: "DE JUSTESSE", rate: "RATÉ" },
  parfait: [l("En plein dans le cadre. Ne prends pas la confiance.", "neutre"), l("Net. Centré. Je suis presque impressionné.", "surpris")],
  correct: [l("Dans le cadre. Pas au centre, mais dans le cadre.", "blase"), l("Ça passe. Comme la plupart des choses.", "blase")],
  juste: [l("De justesse. Il lui manque une épaule, mais on reconnaît l'intention.", "plisse"), l("Tu l'as eu par le bord. Ça compte. À peine.", "plisse")],
  tot: [l("Trop tôt. Tu as photographié l'idée de quelqu'un.", "narquois"), l("Il n'était pas encore là. Tu anticipes trop, c'est épuisant.", "blase")],
  tard: [l("Trop tard. Il est parti vivre sa vie. Sans toi.", "narquois"), l("Raté. Tu as photographié un lampadaire. Il est commun.", "blase")],
  vide: [l("Il n'y a personne. Tu viens de gâcher une pose sur du vide. Je compatis, je suis fait pour ça.", "blase")],
  slow: l("Je ralentis le monde pour toi. Ne t'y habitue pas.", "narquois"),
  keyboard: "Espace ou Entrée pour déclencher",
};

/** Les deux cartes truquées de l'entraînement. */
export const CARTES_TUTO = {
  figurant: {
    nickname: "Le Passant",
    title: "Figurant de sa Propre Vie",
    flavor: "Il traverse le décor sans regarder la caméra. Professionnel.",
    after: [l("{r}. Un figurant. Il en faut, sinon les rares n'auraient personne à qui se comparer.", "blase")],
  },
  livreur: {
    nickname: "Le Livreur",
    title: "Livraison Non Assurée",
    flavor: "Trois pizzas, un virage, aucune garantie.",
    /** `{r}` : le nom de la rareté ; `{pct}` : sa vraie probabilité. Les deux sont lus dans les règles du jeu. */
    after: [l("{r}. Profite, c'était truqué. Dehors, c'est {pct} % des gens.", "narquois")],
  },
};

export const REVELATION = {
  hint: "Touche la carte",
  keep: "Continuer",
};

/** Le code du photographe : quatre règles à jurer, doigt maintenu. */
export const CODE = {
  title: "Le code du photographe",
  intro: l("Dernière chose. Dehors, ce sont de vrais gens. Il y a des règles, et celles-là ne sont pas drôles.", "neutre"),
  hold: "Maintiens pour jurer",
  sworn: "JURÉ",
  rules: [
    { id: "enfants", title: "Les enfants, jamais.", text: "Si tu hésites sur l'âge, c'est non. L'IA refuse aussi, et elle te rend ta pose." },
    { id: "lieux", title: "Dans la rue. Pas par la fenêtre.", text: "Lieux publics seulement. Personne chez soi, personne qui va mal, personne qui ne peut pas partir." },
    { id: "distance", title: "Une photo, et tu disparais.", text: "On ne suit personne. On n'insiste pas. On te dit non, c'est non, et tu effaces." },
    { id: "secret", title: "Rien ne sort du groupe.", text: "Les photos restent entre vous. Quelqu'un retrouve sa carte et veut la voir disparaître : elle disparaît." },
  ],
  /** `{r3}` : le nom de la quatrième rareté. */
  done: l("Bien. Te voilà photographe avec une éthique. C'est rare. {r3}, au moins.", "content"),
  progress: (n: number, total: number) => `${n} sur ${total}`,
};

export const CASIER = {
  kicker: "Dernière formalité",
  title: "Ton casier",
  intro: l("Il te faut un nom. Pas le vrai, personne n'en veut. Et un mot de passe, que tu oublieras.", "blase"),
  username: "Pseudo",
  usernameHelp: "2 à 20 caractères",
  password: "Mot de passe",
  passwordHelp: "6 caractères minimum",
  submit: "Ouvrir mon casier",
  busy: "Ouverture…",
  login: "J'ai déjà un casier",
  done: l("C'est signé. Bienvenue dans la collection.", "content"),
  errors: {
    short: "Trop court. Même moi j'ai un nom plus long.",
    password: "Six caractères minimum. Ce n'est pas moi qui fais les règles.",
    offline: "Pas de réseau. Je ne peux pas ouvrir ton casier d'ici.",
  },
};

export const PASSER = "Passer";
export const SUITE = "Toucher pour continuer";

// --- En jeu ------------------------------------------------------------------

export const ATTENTE: Line[] = [
  l("Je développe. Ça prend le temps que ça prend.", "blase"),
  l("L'IA regarde ta photo. Elle a vu pire. Elle a vu bien pire.", "plisse"),
  l("On juge la tenue, la pose, l'attitude. Jamais la personne. On a des principes, figure-toi.", "neutre"),
  l("Patience. La chimie, c'est lent. La mauvaise foi, c'est instantané.", "narquois"),
  l("Toujours là. La carte aussi, bientôt.", "blase"),
];

/**
 * Une liste par rang de rareté, du plus courant au plus rare.
 * Les noms ne sont jamais écrits en dur : `{r}` est le nom de la rareté de la carte,
 * `{r0}` celui de la plus courante, lus dans lib/game.ts (voir rarity.ts).
 */
export const CAPTURE: Line[][] = [
  [l("{r}. Il en faut. C'est même la majorité, c'est le principe.", "blase"), l("Un figurant de plus. La rue en est pleine.", "blase"), l("{r}. Garde-la, ça fait du volume.", "neutre")],
  [l("{r}. Comme {r0}, mais avec de l'ambition.", "plisse"), l("{r}. Pas mal. Pas bien non plus.", "blase")],
  [l("{r}. Là, tu commences à m'intéresser.", "neutre"), l("{r}. J'ai failli sourire.", "narquois")],
  [l("{r}. Tu l'as vu avant tout le monde.", "surpris"), l("{r}. Je note que tu as l'œil. Je ne le répéterai pas.", "narquois")],
  [l("{r}. Je… non, rien. Bravo.", "surpris"), l("{r}. Montre-la au groupe. Regarde-les faire semblant d'être contents.", "content")],
  [l("{r}. Je peux être jeté tranquille, j'ai tout vu.", "content")],
];

export const PREMIERE: Line = l("Ta première vraie carte. Dans dix ans, elle vaudra exactement pareil.", "narquois");

export const ECHEC = {
  film: [l("Plus de pellicule. Même moi, j'ai des limites. Surtout moi.", "blase"), l("Vide. Reviens plus tard, ou va vivre un peu en attendant.", "blase")],
  refus: [l("Refusée. Je t'ai rendu ta pose. Ne me remercie pas, c'est le règlement.", "neutre"), l("L'IA a dit non. Elle a ses raisons, et elles sont meilleures que les tiennes.", "plisse")],
  reseau: [l("Pas de réseau. Dans la rue, ça arrive. Ta pose n'a pas bougé.", "blase")],
  autre: [l("Ça a planté. Pas ta faute, pour une fois.", "surpris")],
};

export const COMBAT = {
  gagne: [l("Victoire. Tes inconnus se battent mieux que toi.", "narquois"), l("Gagné. Ils ne sauront jamais qu'ils ont fait ça pour toi.", "content")],
  perdu: [l("Perdu. Tes cartes ont fait ce qu'elles pouvaient. Toi, non.", "blase"), l("Défaite. Va photographier des gens plus motivés.", "narquois")],
};

export const DIVERS = {
  daily: [l("Des jetons pour être venu. La vie devrait marcher comme ça.", "blase"), l("Ton salaire. Tu n'as rien fait pour le mériter, c'est beau.", "narquois")],
  tradeAccept: [l("Échange conclu. Quelqu'un s'est fait avoir. À toi de deviner qui.", "narquois")],
  tradePropose: [l("Proposition envoyée. Maintenant on attend. Comme pour tout.", "blase")],
  delete: [l("Supprimée. La carte, la photo, tout. Elle n'a jamais existé.", "neutre")],
  train: [l("Entraînée. Elle progresse. Elle, au moins.", "narquois")],
  group: [l("Un groupe. Dix personnes qui se jugent en cartes. L'amitié, quoi.", "content")],
  riche: [l("Riche. Dépense tout, tu ne l'emporteras pas.", "narquois")],
  offline: [l("Hors ligne. Ce qui est à l'écran reste là, le reste attendra. Les gens, eux, continuent d'exister. C'est fou.", "blase")],
  online: [l("Le réseau est revenu. On reprend.", "neutre")],
  plein: [l("Pellicule pleine. Chaque minute ici, c'est une rare qui passe dehors.", "plisse")],
  retour: [l("Te revoilà. La rue t'attend. Elle ne le sait pas encore.", "blase"), l("De retour. J'ai compté les heures. Non, c'est faux.", "narquois"), l("Encore toi. Tant mieux, je m'ennuyais. Ne le répète pas.", "blase")],
  nuit: [l("Il est tard. Les meilleures rares sortent maintenant. Les pires aussi.", "plisse")],
  /** Pour les joueurs déjà inscrits qui n'ont jamais vu le prologue. */
  bonjour: [l("Je suis Jetable. On m'a installé ici pour commenter. Touche-moi pour régler le son ou revoir le tutoriel.", "neutre")],
  touche: [l("Oui ?", "plisse"), l("Tu veux quoi.", "blase"), l("Je travaille, là. Enfin, je suis là.", "blase")],
};

// --- Première capture guidée ---------------------------------------------------

export const COACH = {
  bouton: l("C'est ici que ça se passe. Le gros bouton rond, en bas. Difficile à rater. Enfin, toi, peut-être.", "narquois"),
  viser: l("Trouve quelqu'un. De loin, une seule photo, et tu connais le code.", "neutre"),
  remplir: l("Remplis ce qu'on te demande, coche la case, et envoie. L'IA fera le reste, et elle n'est pas tendre.", "blase"),
  fini: l("Voilà. Tu sais faire. Je te laisse, j'ai des poses à ne pas gâcher.", "content"),
  /** Compte ouvert, mais pas encore de groupe : sans lui, pas de collection. */
  groupe: l("Il te manque un groupe. Crée le tien, ou colle le code qu'un pote t'a envoyé. Tout seul, tu collectionnes dans le vide.", "neutre"),
  skip: "J'ai compris",
};

// --- Installation, hors ligne, réglages ------------------------------------------

export const INSTALL = {
  title: "Mets-moi dans ta poche",
  pitch: l("Sur ton écran d'accueil, je démarre plus vite, en plein écran. Et dehors, tu me trouves avant que la personne ait tourné au coin.", "neutre"),
  offer: l("Mets-moi sur ton écran d'accueil. Dehors, tu me trouveras plus vite que dans tes onglets.", "neutre"),
  go: "Installer",
  how: "Comment faire",
  later: "Plus tard",
  done: l("Installé. Je suis dans ta poche. Fais attention en t'asseyant.", "content"),
  ios26: ["Touche les trois points, à droite de la barre d'adresse.", "Choisis Partager.", "Puis « Sur l'écran d'accueil ».", "Laisse « Ouvrir comme app web » activé, et touche Ajouter."],
  ios: ["Touche le bouton Partager, en bas de l'écran.", "Fais défiler et choisis « Sur l'écran d'accueil ».", "Touche Ajouter."],
  menu: ["Ouvre le menu du navigateur, les trois points en haut à droite.", "Choisis « Installer l'application » ou « Ajouter à l'écran d'accueil ».", "Confirme."],
  inApp: "Tu es dans le navigateur d'une autre appli. Ouvre cette page dans Safari ou Chrome : ici, je ne peux ni m'installer, ni toujours ouvrir l'appareil photo.",
  copy: "Copier le lien",
  copied: "Lien copié",
  desktop: "Sur ordinateur, cherche l'icône d'installation dans la barre d'adresse. Mais ce jeu se joue dehors, avec un téléphone.",
  installed: "C'est déjà installé. Tu es dedans.",
};

export const HORS_LIGNE = {
  chip: "Hors ligne",
  update: "Nouvelle version prête",
  reload: "Mettre à jour",
  gate: {
    title: "Pas de réseau",
    text: l("Sans Internet, je ne peux pas ouvrir ta collection. Elle n'a pas bougé. Elle t'attend, elle n'a que ça à faire.", "blase"),
    retry: "Réessayer",
    note: "Je réessaie tout seul dès que le réseau revient.",
  },
};

export const REGLAGES = {
  title: "Réglages de Jetable",
  subtitle: "Son, vibrations, animations",
  sound: "Son",
  volume: "Volume",
  haptics: "Vibrations",
  hapticsNoteIOS: "Sur iPhone, seuls certains boutons vibrent : c'est tout ce que Safari autorise.",
  hapticsNoteNone: "Ce navigateur ne sait pas faire vibrer le téléphone.",
  motion: "Animations",
  motionAuto: "Comme le téléphone",
  motionFull: "Toutes",
  motionReduced: "Réduites",
  jetable: "Commentaires de Jetable",
  jetableHelp: "Coupé, il se tait. Il n'en pense pas moins.",
  replay: "Revoir le tutoriel",
  install: "Installer l'app",
  lab: "Labo des sensations",
  close: "Fermer",
  test: "Tester",
};

/** Remplace `{clé}` par sa valeur. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}
