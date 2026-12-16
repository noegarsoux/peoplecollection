import { COMBOS, FACETS, TAGS, TAG_BY_ID, type Facet } from "./taxonomy";

// Ramène ce que dit l'IA (ou les traits d'une ancienne carte) au vocabulaire de taxonomy.ts.

export type RawTag = { facet: string; value: string };

const ARTICLES = new Set(["le", "la", "les", "l", "un", "une", "des", "du", "de", "d", "en", "au", "aux", "sa", "son", "ses"]);

/** minuscules, sans accents ni ponctuation, sans articles, pluriels simples retirés */
export function norm(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w && !ARTICLES.has(w))
    .map((w) => (w.length > 3 && /[sx]$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w))
    .join(" ");
}

export const slug = (s: string) => norm(s).replace(/ /g, "-").slice(0, 24);

// Index des synonymes normalisés → tag. Une forme partagée par deux tags garde le premier (ordre du fichier).
const SYN = new Map<string, string>();
for (const d of TAGS) {
  for (const s of [d.label, d.id.split(":")[1], ...d.syn]) {
    const k = norm(s);
    if (k && !SYN.has(`${d.facet}|${k}`)) SYN.set(`${d.facet}|${k}`, d.id);
    if (k && !SYN.has(`*|${k}`)) SYN.set(`*|${k}`, d.id);
  }
}
// Pour la recherche dans un texte libre : formes les plus longues d'abord.
const PHRASES = [...new Set([...SYN.keys()].filter((k) => k.startsWith("*|")).map((k) => k.slice(2)))].sort((a, b) => b.length - a.length);

// Tags libres interdits : tout ce qui touche au corps, au visage, à l'identité, à la santé.
// Volontairement large : un tag libre bloqué ne fait que ne pas créer de collection.
const BANNED = [
  "corps", "gros", "grosse", "mince", "maigre", "obese", "poid", "taille", "petit", "grand", "chauve", "calvit", "cheveu", "coiffure",
  "barbe", "moustache", "visage", "nez", "dent", "oreille", "yeux", "oeil", "peau", "bronz", "ride", "vieu", "vieil", "age", "jeune", "ado",
  "noir", "blanc", "arabe", "asiat", "africain", "rebeu", "renoi", "juif", "musulman", "chretien", "voile", "religi", "origine",
  "gay", "lesbien", "trans", "homo", "femme", "homme", "fille", "garcon", "meuf", "mec", "enceinte",
  "handicap", "fauteuil roulant", "malade", "maladie", "cancer", "depress", "alcoolique", "drogue", "joint", "coke", "cocaine", "clope", "cigarette",
  "sexy", "nu", "nue", "sein", "fesse", "seins", "moche", "laid", "beau", "belle", "canon", "pauvre", "riche", "endormi", "dort", "pleure",
];
export function isSafeFree(value: string): boolean {
  const words = norm(value).split(" ");
  const joined = ` ${words.join(" ")} `;
  return !BANNED.some((b) => (b.includes(" ") ? joined.includes(` ${b} `) : words.some((w) => w === b || (b.length >= 4 && w.startsWith(b)))));
}

const FREE_FACETS = new Set<Facet>(["action", "tenue", "objet"]);

/** Un tag proposé par l'IA → id du vocabulaire, tag libre « facette:slug », ou null. */
export function normalizeTag(raw: RawTag): string | null {
  const facet = norm(raw?.facet ?? "").replace(/ /g, "") as Facet;
  const value = norm(raw?.value ?? "");
  if (!value || !(FACETS as readonly string[]).includes(facet)) return null;
  // l'IA peut renvoyer directement l'id
  const direct = value.includes(":") ? value : `${facet}:${value.replace(/ /g, "")}`;
  if (TAG_BY_ID.has(direct)) return direct;
  const hit = SYN.get(`${facet}|${value}`) ?? SYN.get(`*|${value}`);
  if (hit) return hit;
  // forme connue contenue dans la valeur (« bière à la main » → objet:biere), même facette seulement
  for (const p of PHRASES) {
    const id = SYN.get(`${facet}|${p}`);
    if (id && ` ${value} `.includes(` ${p} `)) return id;
  }
  // Métier et lieu : vocabulaire seulement. Pas de métier deviné, pas de nom de rue, d'enseigne ou de ville
  // qui permettrait de retrouver un inconnu photographié dans la rue.
  if (!FREE_FACETS.has(facet)) return null;
  const words = value.split(" ");
  if (words.length > 3 || value.length < 3 || value.length > 24 || !isSafeFree(value)) return null;
  return `${facet}:${slug(value)}`;
}

export function normalizeTags(raw: unknown, max = 8): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const r of raw) {
    const id = typeof r === "string" ? normalizeTag(splitStringTag(r)) : normalizeTag(r as RawTag);
    if (id && !out.includes(id)) out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

function splitStringTag(s: string): RawTag {
  const i = s.indexOf(":");
  return i > 0 ? { facet: s.slice(0, i), value: s.slice(i + 1) } : { facet: "", value: s };
}

/** Tags du vocabulaire retrouvés dans des textes libres (traits d'une carte sans tags). Jamais de tag libre. */
export function inferTags(texts: string[]): string[] {
  const out = new Set<string>();
  for (const text of texts) {
    const n = ` ${norm(text)} `;
    for (const p of PHRASES) {
      if (p.length >= 3 && n.includes(` ${p} `)) out.add(SYN.get(`*|${p}`)!);
    }
  }
  return [...out];
}

/** Tags d'une carte : ceux de l'IA, plus ceux devinés dans les traits, plus les combinaisons. */
export function cardTags(card: { tags?: string[] | null; traits?: string[] | null }): string[] {
  const base = new Set<string>([...(card.tags ?? []), ...inferTags(card.traits ?? [])]);
  for (const c of COMBOS) if (c.all.every((id) => base.has(id))) base.add(c.id);
  return [...base];
}
