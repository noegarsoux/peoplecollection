import type { CardView } from "../types";

/**
 * Portraits de démonstration dessinés en SVG : aucune vraie personne.
 * Ils imitent une photo au flash (fond sombre, sujet surexposé, vignette).
 */
export function fakePortrait(seed: number, bg: string, shirt: string, skin = "#e9b999", hair = "#2a1a14"): string {
  const r = (n: number) => {
    const x = Math.sin(seed * 99.13 + n * 17.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const tiltHead = (r(1) - 0.5) * 14;
  const hairStyle = Math.floor(r(2) * 3);
  const blobs = Array.from({ length: 7 }, (_, i) => {
    const cx = r(10 + i) * 400;
    const cy = r(20 + i) * 300;
    const rad = 14 + r(30 + i) * 46;
    const hue = Math.floor(r(40 + i) * 360);
    return `<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${rad.toFixed(0)}" fill="hsl(${hue} 90% 60%)" opacity=".5" filter="url(#b)"/>`;
  }).join("");
  const hairs = [
    `<path d="M128 196c-8-70 22-112 74-112s84 40 72 112c-10-38-30-58-72-60-40 0-64 22-74 60z" fill="${hair}"/>`,
    `<path d="M112 380c-30-150 4-300 88-300s118 150 88 300z" fill="${hair}"/>`,
    `<path d="M126 190c0-62 30-100 74-100s74 38 74 100c-16-34-36-52-74-54-38 2-58 20-74 54z" fill="${hair}"/><circle cx="200" cy="80" r="30" fill="${hair}"/>`,
  ][hairStyle];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice">
<defs>
<filter id="b"><feGaussianBlur stdDeviation="18"/></filter>
<filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="${seed}"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 .5 0 0 0 -.18"/></filter>
<radialGradient id="v" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".78"/></radialGradient>
<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity=".18"/></linearGradient>
</defs>
<rect width="400" height="520" fill="${bg}"/>
${blobs}
<g transform="rotate(${tiltHead.toFixed(1)} 200 300)">
<path d="M40 520c6-110 60-166 160-166s154 56 160 166z" fill="${shirt}"/>
<path d="M40 520c6-110 60-166 160-166s154 56 160 166z" fill="url(#s)"/>
<rect x="170" y="290" width="60" height="84" rx="26" fill="${skin}"/>
<rect x="170" y="290" width="60" height="84" rx="26" fill="#000" opacity=".16"/>
${hairStyle === 1 ? hairs : ""}
<ellipse cx="200" cy="204" rx="74" ry="92" fill="${skin}"/>
<ellipse cx="200" cy="204" rx="74" ry="92" fill="url(#s)"/>
${hairStyle === 1 ? `<path d="M126 190c0-62 30-100 74-100s74 38 74 100c-16-34-36-52-74-54-38 2-58 20-74 54z" fill="${hair}"/>` : hairs}
<ellipse cx="172" cy="212" rx="8" ry="5" fill="#1a1210"/><ellipse cx="228" cy="212" rx="8" ry="5" fill="#1a1210"/>
<circle cx="175" cy="210" r="2" fill="#fff"/><circle cx="231" cy="210" r="2" fill="#fff"/>
<path d="M172 250q28 ${(14 + r(5) * 22).toFixed(0)} 56 0" stroke="#7a2a22" stroke-width="6" fill="none" stroke-linecap="round"/>
</g>
<rect width="400" height="520" fill="url(#v)"/>
<rect width="400" height="520" filter="url(#g)" opacity=".5"/>
</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const stats = (atk: number, def: number, vit: number) => [
  { key: "atk", label: "ATQ", value: atk, max: 200 },
  { key: "def", label: "DEF", value: def, max: 200 },
  { key: "vit", label: "VIT", value: vit, max: 200 },
];

export const SAMPLES: CardView[] = [
  {
    id: "s1", name: "Théo", epithet: "Gardien du canapé", rarity: "commune",
    photoUrl: fakePortrait(1, "#2b3a4a", "#8a9aa8"),
    type: { label: "Chill", color: "#2fb8a6" }, hp: 174, level: 1, stats: stats(42, 71, 38), serial: 12,
    abilities: [
      { name: "Sieste tactique", tag: "Soin", cooldown: 0, text: "Récupère quelques PV en fermant les yeux deux minutes." },
      { name: "Plaid défensif", tag: "Bouclier d'équipe", cooldown: 3, text: "Toute l'équipe encaisse mieux pendant deux tours." },
    ],
    flavor: "Je bouge pas, on est bien là.",
  },
  {
    id: "s2", name: "Inès", epithet: "Reine du buffet", rarity: "peu-commune",
    photoUrl: fakePortrait(2, "#3a4a1c", "#e8e0c8", "#c98f6b", "#1b120e"),
    type: { label: "Gourmand", color: "#8dbb1e" }, hp: 222, level: 3, stats: stats(58, 80, 47), serial: 27,
    abilities: [
      { name: "Dernière part", tag: "Frappe", cooldown: 0, text: "Elle était pour elle, et tout le monde le savait." },
      { name: "Tournée de chips", tag: "Soin", cooldown: 2, text: "Soigne l'allié le plus mal en point." },
    ],
    flavor: "Qui a fini le houmous ?",
  },
  {
    id: "s3", name: "Malik", epithet: "Cerveau de 3 h du matin", rarity: "rare",
    photoUrl: fakePortrait(3, "#101c44", "#1f2430", "#a8744f", "#0d0a09"),
    type: { label: "Stratège", color: "#3d6bff" }, hp: 252, level: 5, stats: stats(77, 64, 82), serial: 41,
    abilities: [
      { name: "Plan en trois étapes", tag: "Boost d'attaque", cooldown: 2, text: "L'équipe frappe plus fort au prochain tour." },
      { name: "Échec et mat", tag: "Frappe", cooldown: 0, text: "Un coup net, calculé depuis le début de la soirée." },
    ],
    flavor: "Faites-moi confiance, j'ai un plan.",
  },
  {
    id: "s4", name: "Jade", epithet: "Tornade de la piste", rarity: "epique",
    photoUrl: fakePortrait(4, "#3a0b3a", "#ff5fa8", "#f0c7a8", "#3a1d10"),
    type: { label: "Danseur", color: "#ff2f8a" }, hp: 288, level: 8, stats: stats(96, 70, 131), serial: 7,
    abilities: [
      { name: "Pas chassé", tag: "Frappe", cooldown: 0, text: "Agit toujours avant tout le monde." },
      { name: "Battle de danse", tag: "Étourdissement", cooldown: 3, text: "L'adversaire, médusé, passe son tour." },
    ],
    flavor: "Poussez-vous, c'est ma chanson.",
  },
  {
    id: "s5", name: "Gabriel", epithet: "L'âme de la soirée", rarity: "legendaire",
    photoUrl: fakePortrait(5, "#4a1606", "#ffd400", "#d9a37d", "#20120a"),
    type: { label: "Ambianceur", color: "#ff4d2e" }, hp: 351, level: 12, stats: stats(148, 92, 104), serial: 3,
    abilities: [
      { name: "Monte le son", tag: "Attaque de zone", cooldown: 3, text: "Toute l'équipe adverse prend la vague de basses." },
      { name: "Allez, une dernière", tag: "Frappe", cooldown: 0, text: "Personne n'a jamais su dire non." },
    ],
    flavor: "On rentre pas avant le lever du soleil.",
  },
  {
    id: "s6", name: "Salomé", epithet: "Celle qu'on n'a vue qu'une fois", rarity: "mythique", holo: true,
    photoUrl: fakePortrait(6, "#0c0a26", "#14121c", "#eac4ae", "#0b0810"),
    type: { label: "Nocturne", color: "#5b5f8f" }, hp: 420, level: 20, stats: stats(171, 133, 158), serial: 1,
    abilities: [
      { name: "Apparition", tag: "Drain", cooldown: 2, text: "Vole l'énergie de sa cible et disparaît dans la foule." },
      { name: "Légende urbaine", tag: "Étourdissement", cooldown: 4, text: "Tout le monde jure l'avoir vue. Personne n'a de preuve." },
    ],
    flavor: "Tu étais là, toi, ce soir-là ?",
  },
];
