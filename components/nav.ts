/**
 * Navigation de l'app : une seule carte des écrans, pour tout le monde.
 *
 * Cinq onglets en bas, dans l'ordre du pouce :
 *   Collection · Combat · [Photo] · Quêtes · QG
 * - Quêtes regroupe tout ce qui donne un but : progression, chasse, objectifs du groupe, soirée.
 * - QG regroupe tout ce qui concerne les autres : fil, classements, échanges, soirées, joueurs, réglages.
 *
 * L'écran courant vit dans l'adresse : `/?g=<groupe>#<onglet>` ou `#qg/<section>`.
 * Les alertes push et les pages annexes (profil, soirée, revendication) pointent ici avec `appHref`.
 *
 * Ajouter un écran (nouveau module) : une tuile dans l'onglet Quêtes (components/Quests.tsx)
 * ou une section du QG (HQ_SECTIONS ci-dessous + components/HQ.tsx). Pas de nouveau bouton dans l'en-tête.
 */

export type Tab = "collection" | "combat" | "capturer" | "quetes" | "qg";
export const TAB_IDS: Tab[] = ["collection", "combat", "capturer", "quetes", "qg"];

export type HqSection = "fil" | "classements" | "echanges" | "soirees" | "joueurs" | "reglages";
export const HQ_SECTIONS: { id: HqSection; label: string }[] = [
  { id: "fil", label: "Fil" },
  { id: "classements", label: "Classements" },
  { id: "echanges", label: "Échanges" },
  { id: "soirees", label: "Soirées" },
  { id: "joueurs", label: "Joueurs" },
  { id: "reglages", label: "Réglages" },
];

export type Route = { tab: Tab; section?: HqSection };

// Anciennes adresses (avant l'unification) et alias pratiques.
const TAB_ALIAS: Record<string, Route> = {
  echanges: { tab: "qg", section: "echanges" },
  groupe: { tab: "qg" },
  photo: { tab: "capturer" },
  chasse: { tab: "quetes" },
};
const SECTION_ALIAS: Record<string, HqSection> = {
  marche: "echanges",
  collections: "joueurs",
  membres: "joueurs",
  "vie-privee": "reglages",
  compte: "reglages",
};

/** Lit `#onglet` ou `#qg/section`. Renvoie null si le hash ne désigne aucun écran. */
export function parseHash(hash: string): Route | null {
  const [head, sub] = hash.replace(/^#/, "").split("/");
  if (!head) return null;
  if (TAB_ALIAS[head]) return TAB_ALIAS[head];
  if (!TAB_IDS.includes(head as Tab)) return null;
  if (head !== "qg") return { tab: head as Tab };
  const section = SECTION_ALIAS[sub] ?? (HQ_SECTIONS.some((s) => s.id === sub) ? (sub as HqSection) : undefined);
  return { tab: "qg", section };
}

export const routeHash = (r: Route) => (r.tab === "qg" && r.section ? `#qg/${r.section}` : `#${r.tab}`);

/** Adresse d'un écran de l'app depuis une autre page (profil, soirée…) ou une alerte. */
export const appHref = (gid: string | null | undefined, hash: string) => `/${gid ? `?g=${encodeURIComponent(gid)}` : ""}#${hash}`;

/** Jour de jeu côté base (bonus quotidien), même fuseau que le serveur. */
export const todayKey = () => new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Brussels" });
