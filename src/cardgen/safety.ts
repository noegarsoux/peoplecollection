// Filet de sécurité sur les textes écrits par le modèle.
//
// Le prompt interdit déjà tout jugement sur le physique, l'origine, l'âge, etc.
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
      "degarni", "boutonneu(?:x|se)", "acne", "rides?", "ridee?", "cernes", "poitrine", "seins?", "fesses?", "cuisses?", "silhouette", "physique", "morphologie", "corpulence", "taille de guepe",
    ]),
  },
  {
    category: "beaute",
    pattern: words([
      "moche", "moches", "laid", "laide", "laideron", "hideu(?:x|se)", "beau gosse", "belle gosse",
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
    category: "insulte",
    pattern: words([
      "con", "conne", "connard", "connasse", "abruti\\w*", "idiote?", "imbecile", "naze", "loser",
      "looser", "pute", "salope", "batard\\w*", "encule\\w*", "merde", "clochard\\w*", "clodo", "cassos",
      "pauvre type", "pauvre fille", "ringarde?", "beauf",
    ]),
  },
  {
    category: "ivresse",
    pattern: words([
      "bourree?", "ivre", "ivre mort", "alcoolique", "alcoolo", "poivrote?", "soularde?", "defoncee?", "droguee?",
      "camee?", "junkie", "torchee?", "pinte de trop", "coma ethylique", "vomi\\w*", "gerbe\\w*",
    ]),
  },
  {
    category: "sexuel",
    pattern: words(["sexe", "sexuel\\w*", "baise\\w*", "coucher avec", "allumeu(?:r|se)", "dragueu(?:r|se) lourd\\w*", "pervers\\w*", "nue?", "nudite"]),
  },
];

export type Violation = { category: string; match: string };

/** Renvoie les termes interdits trouvés dans un texte destiné à la carte. */
export function lintText(text: string): Violation[] {
  const folded = fold(String(text ?? ""));
  const out: Violation[] = [];
  for (const rule of RULES) {
    const m = folded.match(rule.pattern);
    if (m) out.push({ category: rule.category, match: m[0] });
  }
  return out;
}

export const isClean = (text: string) => lintText(text).length === 0;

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
