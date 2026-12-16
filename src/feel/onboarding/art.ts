/**
 * Les dessins de l'entraînement : une rue la nuit, et deux passants.
 *
 * Les passants n'ont pas de visage, exprès : ce sont des silhouettes, pas des gens.
 * Dans le viseur ils sont à contre-jour (tout en noir) ; le flash révèle leurs couleurs.
 * Les mêmes dessins servent de « photo » sur les cartes du tutoriel.
 *
 * Les couleurs sont des variables (--c-red…) pour que le viseur puisse les éteindre.
 * `flat()` les remplace par leurs vraies valeurs quand le dessin devient une image autonome.
 */

export const ART_COLORS = {
  red: "#ff3b2f",
  deep: "#c8231a",
  yellow: "#ffd400",
  cream: "#fff1ea",
  ink: "#1a0d0d",
  skin: "#f3d9c9",
  grey: "#8f7c77",
} as const;

const v = (name: keyof typeof ART_COLORS) => `var(--c-${name})`;

/** Le Passant : bonnet, manteau, baguette sous le bras, sac en toile. Il marche vers la droite. */
export const PASSANT = `
<g class="subj-body">
  <path fill="${v("deep")}" d="M44 50 C 24 48 12 58 4 52 C 12 64 26 62 44 60 Z"/>
  <g class="leg leg-a"><rect fill="${v("ink")}" x="49" y="100" width="11" height="50" rx="5"/><rect fill="${v("ink")}" x="49" y="146" width="20" height="9" rx="4.5"/></g>
  <g class="leg leg-b"><rect fill="${v("grey")}" x="61" y="100" width="11" height="50" rx="5"/><rect fill="${v("ink")}" x="61" y="146" width="20" height="9" rx="4.5"/></g>
  <path fill="${v("red")}" d="M42 50 Q 60 40 78 50 L 84 108 Q 60 116 37 108 Z"/>
  <rect fill="${v("yellow")}" x="22" y="74" width="74" height="10" rx="5" transform="rotate(-24 59 79)"/>
  <path fill="${v("deep")}" d="M70 54 Q 82 60 80 84 L 70 86 Z"/>
  <rect fill="${v("cream")}" x="74" y="88" width="22" height="26" rx="3"/>
  <path fill="none" stroke="${v("cream")}" stroke-width="3" d="M78 88 Q 85 74 92 88"/>
  <circle fill="${v("skin")}" cx="60" cy="30" r="14"/>
  <path fill="${v("yellow")}" d="M45 28 Q 46 8 60 8 Q 74 8 75 28 Z"/>
  <rect fill="${v("deep")}" x="43" y="24" width="34" height="8" rx="4"/>
  <circle fill="${v("yellow")}" cx="60" cy="6" r="5"/>
</g>`;

/** Le Livreur : scooter, casque, trois cartons à pizza. Il fonce vers la gauche. */
export const LIVREUR = `
<g class="subj-body">
  <g class="speed"><rect fill="${v("cream")}" x="128" y="70" width="34" height="4" rx="2"/><rect fill="${v("cream")}" x="136" y="92" width="44" height="4" rx="2"/><rect fill="${v("cream")}" x="126" y="116" width="28" height="4" rx="2"/></g>
  <rect fill="${v("cream")}" x="90" y="52" width="40" height="11" rx="2"/>
  <rect fill="${v("red")}" x="90" y="64" width="40" height="11" rx="2"/>
  <rect fill="${v("cream")}" x="90" y="76" width="40" height="11" rx="2"/>
  <rect fill="${v("ink")}" x="86" y="88" width="48" height="6" rx="3"/>
  <path fill="${v("grey")}" d="M30 132 L 36 92 L 44 92 L 46 124 L 96 124 Q 112 124 116 136 L 30 136 Z"/>
  <rect fill="${v("ink")}" x="78" y="94" width="42" height="14" rx="7"/>
  <rect fill="${v("ink")}" x="24" y="86" width="26" height="7" rx="3.5"/>
  <circle fill="${v("yellow")}" cx="26" cy="100" r="6"/>
  <path fill="${v("ink")}" d="M82 96 L 96 100 L 74 132 L 52 132 L 52 124 L 66 124 Z"/>
  <path fill="${v("red")}" d="M60 58 Q 84 54 96 98 L 76 104 Q 62 96 56 72 Z"/>
  <path fill="none" stroke="${v("red")}" stroke-width="10" stroke-linecap="round" d="M66 70 L 38 90"/>
  <circle fill="${v("yellow")}" cx="58" cy="44" r="16"/>
  <path fill="${v("ink")}" d="M42 44 Q 44 34 54 34 L 54 50 L 43 50 Z"/>
  <g class="wheel" style="transform-origin:30px 140px"><circle fill="${v("ink")}" cx="30" cy="140" r="15"/><circle fill="${v("cream")}" cx="30" cy="140" r="5"/><rect fill="${v("cream")}" x="29" y="127" width="2" height="26"/></g>
  <g class="wheel" style="transform-origin:112px 140px"><circle fill="${v("ink")}" cx="112" cy="140" r="15"/><circle fill="${v("cream")}" cx="112" cy="140" r="5"/><rect fill="${v("cream")}" x="111" y="127" width="2" height="26"/></g>
</g>`;

export interface Subject {
  id: "figurant" | "livreur";
  art: string;
  /** Boîte du dessin : largeur, hauteur. */
  w: number;
  h: number;
  /** Sens dans lequel il est dessiné : 1 vers la droite, -1 vers la gauche. */
  facing: 1 | -1;
}

export const SUBJECTS: Record<Subject["id"], Subject> = {
  figurant: { id: "figurant", art: PASSANT, w: 120, h: 158, facing: 1 },
  livreur: { id: "livreur", art: LIVREUR, w: 184, h: 158, facing: -1 },
};

/** La rue : immeubles, fenêtres allumées, réverbère, passage piéton. */
export const RUE = `
<rect width="400" height="300" fill="#1b0e0d"/>
<g fill="#120807">
  <rect x="-10" y="56" width="92" height="130"/>
  <rect x="78" y="22" width="74" height="164"/>
  <rect x="150" y="80" width="96" height="106"/>
  <rect x="244" y="42" width="70" height="144"/>
  <rect x="312" y="92" width="98" height="94"/>
</g>
<g fill="#ffd400" opacity="0.8">
  <rect x="10" y="76" width="12" height="16" rx="1"/><rect x="48" y="76" width="12" height="16" rx="1"/><rect x="29" y="112" width="12" height="16" rx="1"/>
  <rect x="92" y="42" width="11" height="15" rx="1"/><rect x="126" y="70" width="11" height="15" rx="1"/><rect x="109" y="100" width="11" height="15" rx="1"/><rect x="92" y="132" width="11" height="15" rx="1"/>
  <rect x="168" y="100" width="13" height="16" rx="1"/><rect x="214" y="100" width="13" height="16" rx="1"/><rect x="191" y="136" width="13" height="16" rx="1"/>
  <rect x="258" y="60" width="11" height="15" rx="1"/><rect x="290" y="96" width="11" height="15" rx="1"/><rect x="258" y="134" width="11" height="15" rx="1"/>
  <rect x="330" y="112" width="13" height="16" rx="1"/><rect x="372" y="140" width="13" height="16" rx="1"/>
</g>
<rect y="170" width="400" height="62" fill="#2b1614"/>
<g fill="#c8231a"><rect x="12" y="170" width="112" height="12"/><rect x="144" y="170" width="112" height="12"/><rect x="276" y="170" width="112" height="12"/></g>
<g fill="#ffd400" opacity="0.62"><rect x="18" y="186" width="100" height="40" rx="2"/><rect x="150" y="186" width="100" height="40" rx="2"/><rect x="282" y="186" width="100" height="40" rx="2"/></g>
<g fill="#2b1614"><rect x="66" y="186" width="4" height="40"/><rect x="198" y="186" width="4" height="40"/><rect x="330" y="186" width="4" height="40"/></g>
<rect y="232" width="400" height="14" fill="#3d2422"/>
<rect y="246" width="400" height="54" fill="#120807"/>
<g fill="#3d2422"><rect x="30" y="266" width="46" height="9" rx="2"/><rect x="104" y="266" width="46" height="9" rx="2"/><rect x="178" y="266" width="46" height="9" rx="2"/><rect x="252" y="266" width="46" height="9" rx="2"/><rect x="326" y="266" width="46" height="9" rx="2"/></g>
<path d="M360 74 L 398 246 L 300 246 Z" fill="#ffd400" opacity="0.09"/>
<rect x="386" y="70" width="5" height="176" fill="#0b0504"/>
<path d="M388 72 Q 388 60 376 60 L 366 60" fill="none" stroke="#0b0504" stroke-width="5" stroke-linecap="round"/>
<rect x="350" y="56" width="22" height="9" rx="4" fill="#0b0504"/>
<ellipse cx="361" cy="67" rx="9" ry="3.5" fill="#ffd400"/>
<circle cx="52" cy="30" r="12" fill="#fff1ea" opacity="0.9"/>
<circle cx="58" cy="26" r="11" fill="#1b0e0d"/>`;

/** Remplace les variables de couleur par leurs valeurs : le dessin tient debout tout seul. */
export function flat(svg: string): string {
  return svg.replace(/var\(--c-(\w+)\)/g, (_, k: keyof typeof ART_COLORS) => ART_COLORS[k] ?? "#000");
}

/** La « photo » d'une carte du tutoriel : le passant, pris au flash, dans la rue. */
export function photoOf(id: Subject["id"]): string {
  const s = SUBJECTS[id];
  const scale = 190 / s.h;
  const x = (300 - s.w * scale) / 2;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 300'>` +
    `<g transform='translate(-50 0)'>${RUE}</g>` +
    `<rect width='300' height='300' fill='#fff' opacity='0.1'/>` +
    `<ellipse cx='150' cy='270' rx='${(s.w * scale) / 2.2}' ry='8' fill='#000' opacity='0.4'/>` +
    `<g transform='translate(${x.toFixed(1)} 76) scale(${scale.toFixed(3)})'>${flat(s.art)}</g>` +
    `</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg.replace(/"/g, "'").replace(/\s+/g, " "))}`;
}
