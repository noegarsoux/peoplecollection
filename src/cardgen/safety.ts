// Filet de sécurité sur les textes écrits par le modèle.
//
// Le ton du jeu est l'humour noir sur la scène et le comportement. Le prompt interdit
// tout jugement sur le physique, l'origine, l'âge, etc., et quelques lignes rouges.
// Ce filtre rattrape les écarts : un champ qui contient un terme interdit est
// remplacé par un texte de secours avant d'atteindre la carte.

/** Minuscules sans accents, pour comparer sans se soucier de la casse. */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’`]/g, "'");
}

type Rule = { category: string; pattern: RegExp };

const words = (list: string[]) => new RegExp(`(?<![a-z])(?:${list.join("|")})(?![a-z])`);

/** Motifs appliqués au texte passé par fold(). */
const RULES: Rule[] = [
  {
    category: "corps",
    pattern: words([
      "gros", "grosse", "grosses", "obese", "obeses", "maigre", "maigres", "maigrichon(?:ne)?",
      "squelettique", "bedaine", "bide", "ventru", "dodue?", "potelee?", "enrobee?", "en surpoids", "surpoids",
      "muscles?", "musclee?", "gringalet", "nain", "naine", "chauve", "calvitie",
      "degarni", "boutonneu(?:x|se)", "acne", "rides?", "ridee?", "double menton", "menton", "poitrine", "seins?", "fesses?", "cuisses?", "silhouette", "physique", "morphologie", "corpulence", "taille de guepe",
    ]),
  },
  {
    category: "beaute",
    pattern: words([
      "laideron", "beau gosse", "belle gosse",
      "bg", "sexy", "bonnasse", "sex[- ]appeal", "seduisante?", "attirante?",
      "mignonne?", "beaute",
    ]),
  },
  {
    category: "origine",
    pattern: words([
      "peau", "teint", "ethni\\w*", "race", "racial\\w*", "metisse?", "arabe", "maghrebin\\w*", "asiat\\w*",
      "chinois\\w*", "africain\\w*", "noir de peau", "blanc de peau", "renoi", "rebeu", "gitan\\w*", "latino", "bronzee?", 
    ]),
  },
  {
    category: "age",
    pattern: words([
      "vieux", "vieille", "vieillard", "vioque", "ancetre", "senior", "boomer", "papy", "mamie", "gamine?", "ado", "adolescente?", "mineure?", "\\d+ ans", "quadra\\w*", "quinqua\\w*", "trentenaire",
    ]),
  },
  {
    category: "sante",
    pattern: words([
      "handicap\\w*", "infirme", "boiteu(?:x|se)", "malade mental", "autiste", "trisomique", "mongol\\w*", "attardee?",
      "debile", "cretin\\w*", "schizo\\w*", "bipolaire", "depressi\\w+", "anorexi\\w+", "boulimi\\w+", "begue",
    ]),
  },
  {
    category: "identite",
    pattern: words([
      "gay", "homo", "homosexuel\\w*", "lesbienne", "trans", "transgenre", "travelo", "pd", "pede", "tapette", "gouine",
      "effeminee?", "garcon manque", "musulman\\w*", "juif", "juive", "chretien\\w*", "catho", "voilee?",
      "religieu(?:x|se)", "religion",
    ]),
  },
  {
    // Les gros mots légers passent (ton roast) ; restent bloquées les insultes sexistes, de classe ou gratuites.
    category: "insulte",
    pattern: words([
      "pute", "salope", "batard\\w*", "encule\\w*", "clochard\\w*", "clodo",
      "cassos", "pauvre type", "pauvre fille", "sous-homme", "dechet humain",
    ]),
  },
  {
    // Insultes franches : bloquées par défaut, permises en mode « Sans pitié ».
    category: "insulte_franche",
    pattern: words(["connard", "connasse", "abruti\\w*", "enfoire\\w*", "trou du cul", "tocard\\w*"]),
  },
  {
    category: "addiction",
    pattern: words(["alcoolique", "alcoolo", "droguee?", "camee?", "junkie", "toxico\\w*", "coma ethylique", "overdose"]),
  },
  {
    category: "ligne_rouge",
    pattern: words([
      "suicid\\w*", "se pendre", "pendue?", "viol", "violeu(?:r|se)", "violee?", "pedo\\w*", "inceste\\w*", "nazi\\w*", "hitler",
      "genocide", "attentat\\w*", "terroriste", "cancer", "sida", "avc",
    ]),
  },
  {
    category: "sexuel",
    pattern: words(["sexe", "sexuel\\w*", "baise\\w*", "coucher avec", "allumeu(?:r|se)", "dragueu(?:r|se) lourd\\w*", "pervers\\w*", "nue?", "nudite"]),
  },
];

/**
 * « Moche », « laid », « hideux » : permis quand le texte vise clairement un choix
 * (tenue, coiffure, pose, photo, décor), bloqués sinon.
 */
const UGLY = words(["moche", "moches", "laid", "laide", "laids", "laides", "hideu(?:x|se|ses)", "affreu(?:x|se|ses)"]);
const CHOSEN_THING = words([
  "chemises?", "pulls?", "tenues?", "costumes?", "lunettes", "chapeaux?", "bonnets?", "coupes?", "coiffures?", "moustaches?",
  "shorts?", "pantalons?", "chaussures", "chaussettes", "vestes?", "t-shirts?", "deguisements?", "cravates?", "casquettes?",
  "selfies?", "photos?", "grimaces?", "poses?", "deco", "decoration", "canapes?", "tapisserie", "papier peint", "nappes?",
  "claquettes", "sandales", "bobs?", "mulets?", "gilets?", "joggings?", "survetements?", "banane", "perruques?",
]);

export type Violation = { category: string; match: string };

/** Renvoie les termes interdits trouvés dans un texte destiné à la carte. */
/** Pour une personne inconnue : en plus du reste, ni gros mots, ni moquerie, ni allusion à son état. */
const STRANGER_EXTRA = words([
  "merde", "con", "conne", "bordel", "putain", "naze", "loser", "looser", "ringarde?", "beauf", "idiote?", "imbecile",
  "bourree?", "ivre", "torchee?", "defoncee?", "gueule", "degaine", "ridicule", "ridicules", "pathetique", "minable",
  "moche", "moches", "laid", "laide", "hideu(?:x|se|ses)", "affreu(?:x|se|ses)", "rate", "ratee", "honte", "honteu(?:x|se)",
  "crime", "cadavre", "suspecte?", "coupable", "louche",
]);

export type LintTone = "noir" | "sans_pitie" | "inconnu";

export function lintText(text: string, tone: LintTone = "noir"): Violation[] {
  const folded = fold(String(text ?? ""));
  const out: Violation[] = [];
  if (tone === "inconnu") {
    const m = folded.match(STRANGER_EXTRA);
    if (m) out.push({ category: "inconnu", match: m[0] });
  }
  const ugly = folded.match(UGLY);
  if (ugly && !CHOSEN_THING.test(folded)) out.push({ category: "beaute", match: ugly[0] });
  for (const rule of RULES) {
    if (tone === "sans_pitie" && rule.category === "insulte_franche") continue;
    const m = folded.match(rule.pattern);
    if (m) out.push({ category: rule.category, match: m[0] });
  }
  return out;
}

export const isClean = (text: string, tone: LintTone = "noir") => lintText(text, tone).length === 0;

/** Retire le markdown, les retours à la ligne et les guillemets superflus, puis coupe proprement. */
export function tidy(text: unknown, max: number): string {
  let s = String(text ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_#`<>{}[\]|]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[«"“'\s]+|[»"”'\s]+$/g, "")
    .trim();
  if (s.length > max) {
    s = s.slice(0, max);
    const cut = s.lastIndexOf(" ");
    if (cut > max * 0.6) s = s.slice(0, cut);
    s = s.replace(/[\s,;:.!?…-]+$/, "") + "…";
  }
  return s;
}
