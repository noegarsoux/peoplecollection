// Vocabulaire des collections partagées.
//
// Chaque tag est « facette:slug ». L'IA en propose à la génération (voir extract.ts), on les ramène
// à ce vocabulaire avec les synonymes, et ce qui n'y est pas devient un tag libre (voir normalize.ts).
//
// Règle de ton : humour noir, mais la cible reste ce que les gens FONT, PORTENT ou TIENNENT, ou
// l'endroit où on les trouve. Jamais le corps, le visage, les cheveux, l'âge, l'origine, la santé.
// Pas de tag « dort » : une personne endormie est refusée à la capture.

export const FACETS = ["metier", "action", "tenue", "lieu", "objet"] as const;
export type Facet = (typeof FACETS)[number];

export const FACET_LABEL: Record<Facet, string> = {
  metier: "Métier",
  action: "Action",
  tenue: "Tenue",
  lieu: "Lieu",
  objet: "Objet",
};

export type TagDef = {
  id: string; // "facette:slug"
  facet: Facet;
  label: string; // nom court du trait, pour l'IA et l'écran
  syn: string[]; // formes que l'IA ou les traits peuvent employer
  name: string; // nom de la collection
  blurb: string; // sous-titre, humour noir
};

export type ComboDef = {
  id: string; // "combo:slug"
  all: string[]; // tous ces tags sur la même carte
  name: string;
  blurb: string;
};

const t = (facet: Facet, slug: string, label: string, syn: string[], name: string, blurb: string): TagDef => ({
  id: `${facet}:${slug}`,
  facet,
  label,
  syn,
  name,
  blurb,
});

export const TAGS: TagDef[] = [
  // --- métier / rôle visible (uniforme, poste, outil de travail) -----------------
  t("metier", "barman", "barman", ["barman", "barmaid", "barmen", "barista", "mixologue", "derriere le bar", "serveur de bar"], "Les Barmen", "Ils t'ont servi le verre de trop. Ils recommenceront."),
  t("metier", "dj", "DJ", ["dj", "platines", "platine", "table de mixage", "aux platines"], "Les DJ", "Responsables de l'acouphène collectif."),
  t("metier", "cuisinier", "cuisinier", ["cuisinier", "cuisiniere", "chef", "cuistot", "toque", "tablier", "aux fourneaux"], "Les Chefs", "Le centre antipoison a leur numéro en favori."),
  t("metier", "serveur", "serveur", ["serveur", "serveuse", "plateau", "porte un plateau"], "Les Serveurs", "Toujours un plateau, jamais un pourboire."),
  t("metier", "musicien", "musicien", ["musicien", "musicienne", "guitariste", "batteur", "bassiste", "pianiste", "joue de la guitare", "guitare", "ukulele", "piano"], "Le Groupe qui ne signera jamais", "Wonderwall. Encore. Personne n'a demandé."),
  t("metier", "sportif", "sportif", ["sportif", "sportive", "footballeur", "joueur de foot", "ballon", "raquette", "coach", "sifflet", "haltere"], "Les Sportifs du dimanche", "Échauffement : deux minutes. Récupération : trois jours."),
  t("metier", "soignant", "blouse blanche", ["medecin", "infirmier", "infirmiere", "blouse blanche", "stethoscope"], "Les Blouses blanches", "Ont prêté serment. Pas celui d'arrêter de boire."),
  t("metier", "photographe", "photographe", ["photographe", "appareil photo", "reflex", "objectif photo"], "Les Paparazzi", "Ont pris mille photos. Aucune où tu es à ton avantage."),
  t("metier", "informaticien", "ordi portable", ["informaticien", "ordinateur", "ordinateur portable", "laptop", "pc portable", "clavier"], "Le Support technique", "Ont éteint et rallumé la soirée. Elle n'est jamais revenue."),
  t("metier", "bricoleur", "bricoleur", ["bricoleur", "bricoleuse", "perceuse", "outil", "marteau", "tournevis", "caisse a outils"], "Les Bricoleurs", "Trois chevilles, un trou dans le mur, zéro permis."),
  t("metier", "securite", "videur", ["videur", "videuse", "securite", "agent de securite", "talkie walkie", "oreillette"], "La Sécurité", "Physionomistes de canapé. Laissent entrer n'importe qui, la preuve."),

  // --- action -----------------------------------------------------------------
  t("action", "danse", "danse", ["danse", "danser", "dansant", "choregraphie", "en train de danser", "pas de danse"], "Les Danseurs", "Rythme approximatif, conviction totale, témoins traumatisés."),
  t("action", "chante", "chante", ["chante", "chanter", "chantant", "karaoke", "micro", "microphone"], "Les Karaokés", "Plainte du voisinage en cours de traitement."),
  t("action", "mange", "mange", ["mange", "manger", "mangeant", "bouche pleine", "croque", "devore"], "La Brigade de la bouche pleine", "Ont parlé la bouche pleine. Ont été compris quand même, hélas."),
  t("action", "trinque", "trinque", ["trinque", "trinquer", "boit", "boire", "cul sec", "gorgee", "leve son verre", "toast"], "Ceux qui trinquent", "Santé ! Dit sans aucune ironie, pour une fois."),
  t("action", "cuisine", "cuisine", ["cuisine", "cuisiner", "fait la cuisine", "remue", "poele", "casserole", "barbecue"], "Les Empoisonneurs amateurs", "Ont cuisiné pour tout le monde. L'enquête est ouverte."),
  t("action", "selfie", "selfie", ["selfie", "autoportrait", "se prend en photo", "bras tendu"], "Le Club du selfie", "Ils ont vu la photo. Ils l'ont gardée quand même."),
  t("action", "telephone", "sur son téléphone", ["telephone", "smartphone", "portable", "scrolle", "sur son telephone", "textote", "ecran de telephone"], "Les Absents", "Physiquement là. Mentalement dans un fil d'actu."),
  t("action", "affale", "affalé", ["affale", "affalee", "vautre", "vautree", "avachi", "avachie", "allonge", "allongee", "etale"], "Les Fusionnés", "Le mobilier les a adoptés. Ils ne sont jamais repartis."),
  t("action", "grimace", "grimace", ["grimace", "tire la langue", "langue tiree", "fait une tete", "louche", "mimique"], "Le Musée des grimaces", "Le vent a tourné. Ils sont restés comme ça."),
  t("action", "fourire", "fou rire", ["fou rire", "eclate de rire", "rit", "rire", "hilare", "mort de rire"], "Les Fous rires", "Ont ri à leur propre blague. Seuls. Longtemps."),
  t("action", "joue", "joue", ["joue", "jouer", "jeu video", "manette", "console", "jeu de societe", "cartes a jouer", "baby foot", "flechettes", "beer pong"], "Les Mauvais perdants", "Ont perdu. Accusent la manette, le dé, l'arbitre, la lune."),
  t("action", "brasenlair", "bras en l'air", ["bras en l air", "bras leves", "mains en l air", "poing leve", "levent les bras"], "Les Bras levés", "Ambiance stade de foot, budget kermesse."),
  t("action", "pointe", "pointe du doigt", ["pointe du doigt", "pointe", "montre du doigt", "doigt tendu"], "Les Délateurs", "Ils montrent du doigt. Ils savent qui. Ils parleront."),
  t("action", "crie", "crie", ["crie", "hurle", "cri", "bouche grande ouverte"], "Les Hurleurs", "Décibels hors norme, arguments hors sujet."),
  t("action", "calin", "câlin", ["calin", "accolade", "enlace", "bras dessus bras dessous", "dans les bras"], "Les Câlins de fin de soirée", "« T'es mon meilleur pote. » Ils l'ont dit à six personnes."),
  t("action", "conduit", "au volant", ["conduit", "au volant", "volant", "conducteur"], "Les Capitaines de soirée", "Sobres, lucides, otages du GPS et de vos chansons."),

  // --- tenue ------------------------------------------------------------------
  t("tenue", "deguisement", "déguisement", ["deguisement", "deguise", "deguisee", "costume de", "cosplay", "perruque", "masque", "cape", "faux nez"], "Les Déguisés", "Thème de la soirée : non communiqué. Ils y sont allés quand même."),
  t("tenue", "costard", "costume cravate", ["costard", "costume cravate", "cravate", "noeud papillon", "smoking", "veste de costume"], "Les Costards", "Habillés pour un enterrement. Le leur, socialement."),
  t("tenue", "lunettessoleil", "lunettes de soleil", ["lunettes de soleil", "solaires", "ray ban"], "Les Lunettes de soleil en intérieur", "Cachent quelque chose. Probablement la soirée d'hier."),
  t("tenue", "chapeau", "chapeau", ["chapeau", "casquette", "bob", "bonnet", "beret", "sombrero", "chapeau de paille"], "Le Club du chapeau", "Accessoire non négociable, même à table, même en deuil."),
  t("tenue", "pyjama", "pyjama", ["pyjama", "peignoir", "robe de chambre", "grenouillere", "chaussons"], "Les Pyjamas", "Sont venus comme ils étaient. Malheureusement."),
  t("tenue", "maillot", "maillot de foot", ["maillot de foot", "maillot", "echarpe de supporter", "tenue de supporter"], "Les Supporters", "Ont perdu trois à zéro. Le maillot aussi a souffert."),
  t("tenue", "chemiseafleurs", "chemise à fleurs", ["chemise a fleurs", "chemise hawaienne", "hawaienne", "imprime tropical"], "Les Chemises à fleurs", "Évadés d'un catalogue de croisière."),
  t("tenue", "capuche", "capuche", ["capuche", "hoodie", "sweat a capuche", "sweat"], "Les Capuches", "Témoins sous X. Ne souhaitent pas être identifiés."),
  t("tenue", "jogging", "jogging", ["jogging", "survetement", "survet", "tenue de sport", "legging"], "Les Joggings", "Tenue de sport, zéro sport. Engagement remarquable."),
  t("tenue", "paillettes", "paillettes", ["paillettes", "sequins", "strass", "tenue doree", "tenue brillante"], "Les Boules à facettes", "Repérables depuis l'espace. Et depuis le commissariat."),
  t("tenue", "couronne", "couronne", ["couronne", "diademe", "serre tete", "cornes", "tiare", "oreilles de lapin"], "La Monarchie", "Couronnés par personne. Abdication réclamée par tous."),

  // --- lieu ---------------------------------------------------------------------
  t("lieu", "canape", "canapé", ["canape", "sofa", "divan", "fauteuil", "pouf"], "Le Canapé", "Les coussins ont signé une main courante."),
  t("lieu", "cuisine", "cuisine", ["dans la cuisine", "plan de travail", "frigo", "refrigerateur", "evier", "cuisine"], "Les Squatteurs de cuisine", "Toujours dans la cuisine aux soirées. Jamais à la vaisselle."),
  t("lieu", "bar", "bar", ["bar", "comptoir", "pub", "troquet", "bistrot", "zinc"], "Les Piliers de comptoir", "Font partie du mobilier. Facturés comme tel."),
  t("lieu", "piste", "piste de danse", ["piste de danse", "dancefloor", "boite de nuit", "en boite", "club", "stroboscope", "lumieres de boite"], "Les Fauves de la piste", "Lâchés à 1h. Retrouvés à 5h. État : inconnu."),
  t("lieu", "plage", "plage", ["plage", "sable", "bord de mer", "mer", "piscine", "transat", "bouee"], "Les Échoués", "Retrouvés sur la plage. Ne se souviennent de rien."),
  t("lieu", "voiture", "voiture", ["voiture", "banquette arriere", "siege passager", "dans la voiture", "habitacle"], "La Banquette arrière", "Ont vécu des choses. La voiture aussi. Elle ne s'en remet pas."),
  t("lieu", "toilettes", "toilettes", ["toilettes", "wc", "salle de bain", "miroir de salle de bain", "lavabo"], "Les Exilés des toilettes", "File d'attente : eux. Raison : classée secret défense."),
  t("lieu", "lit", "lit", ["lit", "couette", "oreiller", "draps", "chambre"], "Les Déserteurs", "Ont déclaré forfait à 23h04. Sans prévenir."),
  t("lieu", "dehors", "dehors", ["terrasse", "balcon", "jardin", "dans la rue", "trottoir", "dehors", "exterieur", "parc"], "Les Prisonniers du balcon", "Sortis prendre l'air. Jamais revenus à l'intérieur."),
  t("lieu", "table", "à table", ["a table", "table", "diner", "repas", "restaurant", "nappe", "attable"], "Les Convives", "Ont commandé une salade. Ont mangé tes frites."),
  t("lieu", "transport", "transports", ["metro", "train", "bus", "tram", "quai", "gare", "avion"], "Les Naufragés du dernier métro", "Ont raté le dernier. Et l'avant-dernier."),
  t("lieu", "marche", "marché", ["marche", "etal", "stand de marche", "brocante", "foire"], "Les Habitués du marché", "Ont tâté tous les melons. N'en ont acheté aucun."),
  t("lieu", "neige", "neige", ["neige", "ski", "montagne", "piste de ski", "telesiege", "luge"], "Les Skieurs", "Ont fait une piste verte. Racontent une noire."),

  // --- objet ----------------------------------------------------------------------
  t("objet", "biere", "bière", ["biere", "pinte", "canette", "demi", "bock", "binouze"], "La Confrérie de la pinte", "Houblon, mousse et décisions regrettables."),
  t("objet", "vin", "vin", ["vin", "verre de vin", "vin rouge", "vin blanc", "verre de rose", "bouteille de vin", "champagne", "coupe de champagne"], "Les Œnologues autoproclamés", "Notes de fruits rouges et de mauvaises décisions."),
  t("objet", "cocktail", "cocktail", ["cocktail", "shot", "shooter", "spritz", "mojito", "paille", "verre a cocktail"], "Les Shots", "Personne n'a rien demandé. Ils en ont commandé dix."),
  t("objet", "malbouffe", "pizza ou burger", ["pizza", "burger", "hamburger", "frites", "kebab", "tacos", "hot dog", "fast food", "chips"], "Les Mangeurs de 3h du matin", "Leur estomac porte plainte. Classée sans suite."),
  t("objet", "gateau", "gâteau", ["gateau", "dessert", "bougies", "part de gateau", "cupcake", "glace"], "Les Gâteaux", "Ont fait un vœu. Il n'a pas été exaucé. Encore."),
  t("objet", "animal", "animal", ["chien", "chat", "animal", "chiot", "chaton", "lapin", "perroquet"], "Ceux qui ont un animal sur la photo", "L'animal a eu une meilleure carte. Évidemment."),
  t("objet", "bouteille", "bouteille", ["bouteille", "goulot", "magnum", "bouteille a la main"], "Les Porteurs de bouteille", "Sont venus avec une bouteille. Repartis avec deux."),
  t("objet", "fleur", "fleurs", ["fleur", "fleurs", "bouquet", "rose a la main", "plante"], "Les Bouquets", "Romantiques. Ou ils viennent de piller un rond-point."),
  t("objet", "ballons", "ballons de fête", ["ballons de baudruche", "ballon de baudruche", "guirlande", "confettis", "cotillons", "chapeau pointu"], "Les Cotillons", "Fête d'anniversaire ou scène de crime : les experts hésitent."),
];

export const COMBOS: ComboDef[] = [
  { id: "combo:canapebiere", all: ["lieu:canape", "objet:biere"], name: "Le Canapé-Bière", blurb: "Mode veille, refroidissement liquide." },
  { id: "combo:canapetel", all: ["lieu:canape", "action:telephone"], name: "Les Plantes vertes", blurb: "Arrosage : wifi. Lumière : écran. Croissance : nulle." },
  { id: "combo:canapeaffale", all: ["lieu:canape", "action:affale"], name: "Ceux qui ont fusionné avec le canapé", blurb: "Le canapé, lui, a demandé une ordonnance d'éloignement." },
  { id: "combo:baldeguise", all: ["action:danse", "tenue:deguisement"], name: "Le Bal masqué raté", blurb: "On ne sait pas qui c'est. On sait que c'était gênant." },
  { id: "combo:alchimistes", all: ["metier:barman", "objet:cocktail"], name: "Les Alchimistes", blurb: "Recette secrète : tout ce qui restait sur le bar." },
  { id: "combo:vindecuisine", all: ["lieu:cuisine", "objet:vin"], name: "Le Vin de cuisine", blurb: "C'était pour la sauce. Officiellement." },
  { id: "combo:chorale", all: ["action:chante", "lieu:bar"], name: "La Chorale de comptoir", blurb: "Répertoire : trois chansons, aucune parole juste." },
  { id: "combo:dernierkebab", all: ["objet:malbouffe", "lieu:dehors"], name: "Le Kebab de la dernière chance", blurb: "Mangé debout, sur le trottoir, à 4h, avec dignité. Presque." },
];

export const TAG_BY_ID = new Map(TAGS.map((d) => [d.id, d]));
export const COMBO_BY_ID = new Map(COMBOS.map((d) => [d.id, d]));

// Nom et sous-titre d'un tag libre (hors vocabulaire), selon sa facette.
const FREE_BLURB: Record<Facet, string> = {
  metier: "Même métier, même syndrome de l'imposteur.",
  action: "Ont tous fait la même chose. Aucun n'a d'excuse.",
  tenue: "Même tenue. Personne n'a prévenu personne. Drame.",
  lieu: "Tous retrouvés au même endroit. L'enquête continue.",
  objet: "Même accessoire. Coïncidence ? Les experts disent non.",
};

export function describeTag(id: string): { id: string; facet: Facet | "combo"; label: string; name: string; blurb: string; free: boolean } | null {
  const combo = COMBO_BY_ID.get(id);
  if (combo) return { id, facet: "combo", label: combo.name, name: combo.name, blurb: combo.blurb, free: false };
  const def = TAG_BY_ID.get(id);
  if (def) return { id, facet: def.facet, label: def.label, name: def.name, blurb: def.blurb, free: false };
  const [facet, slug] = id.split(":");
  if (!slug || !(FACETS as readonly string[]).includes(facet)) return null;
  const label = slug.replace(/-/g, " ");
  return { id, facet: facet as Facet, label, name: `Le Club « ${label} »`, blurb: FREE_BLURB[facet as Facet], free: true };
}
