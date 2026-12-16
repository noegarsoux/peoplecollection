/** L'éclat : motif signature du jeu, le flash de l'appareil photo. */
export const SPARK_PATH =
  "M12 0c.9 7.6 3.5 10.2 12 12-8.5 1.8-11.1 4.4-12 12-.9-7.6-3.5-10.2-12-12 8.5-1.8 11.1-4.4 12-12z";

const GLYPHS: Record<string, string> = {
  spark: SPARK_PATH,
  flame: "M12.5 1c.6 4.6 5.5 6.6 5.5 12.4A6.2 6.2 0 0 1 12 20a6.2 6.2 0 0 1-6-6.6c0-2.3 1-3.9 2.3-5.2.1 2 .9 3.2 2 3.6C10 7.6 10.4 4.4 12.5 1z",
  bolt: "M13.5 1 4 13.5h6.2L8.8 23 20 9.5h-6.6z",
  heart: "M12 21.5s-9-5.8-9-12.3a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.5-9 12.3-9 12.3z",
  leaf: "M21 3C10.5 3 3.5 8.5 3.5 16c0 1.7.4 3.3 1.1 4.5C6 14.5 10 10.5 15.5 8.5 11 11.5 8.2 15.5 7.2 20.5 15 21.5 21 15.5 21 3z",
  eye: "M12 4.5C5.5 4.5 1.5 12 1.5 12s4 7.5 10.5 7.5S22.5 12 22.5 12s-4-7.5-10.5-7.5zm0 3.7a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6z",
  drop: "M12 1.5s7.5 8.3 7.5 13.5a7.5 7.5 0 0 1-15 0C4.5 9.8 12 1.5 12 1.5z",
  moon: "M20.5 14.5A9 9 0 0 1 9.5 3.5a9 9 0 1 0 11 11z",
  note: "M9 3h11v11.5a3.5 3.5 0 1 1-2.5-3.350V6.5h-6v10a3.5 3.5 0 1 1-2.5-3.350z",
  cherry: "M17 2c-5 1-8 5-9 10a4.5 4.5 0 1 0 2.2.6C11 9 12.5 6.5 15 5c-.5 3 0 6 1.3 8.200a4.5 4.5 0 1 0 2-.9C17 10 16.5 6 17 2z",
};

/** Glyphes des huit types du jeu. Un type inconnu retombe sur un glyphe stable. */
const BY_LABEL: Record<string, string> = {
  ambianceur: "flame",
  chill: "leaf",
  stratege: "eye",
  chaos: "bolt",
  danseur: "note",
  charmeur: "heart",
  gourmand: "cherry",
  nocturne: "moon",
};

function slug(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function glyphFor(label: string, glyph?: string) {
  if (glyph && GLYPHS[glyph]) return glyph;
  const known = BY_LABEL[slug(label)];
  if (known) return known;
  const names = Object.keys(GLYPHS);
  return names[hash(label) % names.length];
}

export function Glyph({ name, className }: { name: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={GLYPHS[name] ?? SPARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

export function Spark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d={SPARK_PATH} fill="currentColor" />
    </svg>
  );
}
