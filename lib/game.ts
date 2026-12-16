// Règles du jeu, partagées entre le serveur et le navigateur.
// Aucune dépendance : ce fichier doit rester importable partout.

export const TYPES = [
  "Ambianceur",
  "Chill",
  "Stratège",
  "Chaos",
  "Danseur",
  "Charmeur",
  "Gourmand",
  "Nocturne",
] as const;
export type CardType = (typeof TYPES)[number];

// Chaque type bat le suivant dans la roue (dégâts x1,5) et subit le précédent (x0,75).
export function typeMultiplier(attacker: CardType, defender: CardType): number {
  const a = TYPES.indexOf(attacker);
  const d = TYPES.indexOf(defender);
  if (a < 0 || d < 0) return 1;
  if ((a + 1) % TYPES.length === d) return 1.5;
  if ((d + 1) % TYPES.length === a) return 0.75;
  return 1;
}
export const beats = (t: CardType) => TYPES[(TYPES.indexOf(t) + 1) % TYPES.length];

export const TYPE_INFO: Record<CardType, { color: string; blurb: string }> = {
  Ambianceur: { color: "#ff4d2e", blurb: "Met le feu à la soirée, frappe fort." },
  Chill: { color: "#2fb8a6", blurb: "Imperturbable, encaisse tout." },
  Stratège: { color: "#3d6bff", blurb: "Calcule chaque coup, boost l'équipe." },
  Chaos: { color: "#b13cff", blurb: "Imprévisible, étourdit l'adversaire." },
  Danseur: { color: "#ff2f8a", blurb: "Rapide, toujours le premier à agir." },
  Charmeur: { color: "#ff9a1f", blurb: "Draine l'énergie des autres." },
  Gourmand: { color: "#8dbb1e", blurb: "Increvable, se soigne en mangeant." },
  Nocturne: { color: "#5b5f8f", blurb: "S'éveille quand les autres dorment." },
};

// Budgets et power volontairement resserrés : un cran de rareté d'écart donne environ
// deux victoires sur trois à l'équipe la plus rare, pas neuf sur dix (mesuré par npm run bench:cardgen).
//
// Noms des raretés : SOURCE UNIQUE pour tout le jeu (cartes, quêtes, succès, classements, fil).
// `label` s'imprime sur la carte ; `plural`, `a` (« une Légende ») et `the` servent aux phrases.
// Pour revenir aux noms classiques (Commune, Rare, Épique…), il suffit de changer ces six lignes.
export const RARITIES = [
  { id: "commune", label: "Quidam", plural: "Quidams", a: "un Quidam", the: "le Quidam", weight: 50, budget: 200, power: 1.0 },
  { id: "peu-commune", label: "Habitué", plural: "Habitués", a: "un Habitué", the: "l'Habitué", weight: 27, budget: 208, power: 1.03 },
  { id: "rare", label: "Tête d'affiche", plural: "Têtes d'affiche", a: "une Tête d'affiche", the: "la Tête d'affiche", weight: 14, budget: 216, power: 1.06 },
  { id: "epique", label: "Icône", plural: "Icônes", a: "une Icône", the: "l'Icône", weight: 6.5, budget: 226, power: 1.1 },
  { id: "legendaire", label: "Légende", plural: "Légendes", a: "une Légende", the: "la Légende", weight: 2.2, budget: 238, power: 1.14 },
  { id: "mythique", label: "Mythe", plural: "Mythes", a: "un Mythe", the: "le Mythe", weight: 0.3, budget: 252, power: 1.2 },
] as const;
export type RarityId = (typeof RARITIES)[number]["id"];
export const rarityOf = (id: string) => RARITIES.find((r) => r.id === id) ?? RARITIES[0];
export const rarityIndex = (id: string) => Math.max(0, RARITIES.findIndex((r) => r.id === id));

export const ABILITY_KINDS = ["frappe", "zone", "soin", "boost", "bouclier", "drain", "etourdir"] as const;
export type AbilityKind = (typeof ABILITY_KINDS)[number];
export const KIND_LABEL: Record<AbilityKind, string> = {
  frappe: "Frappe",
  zone: "Attaque de zone",
  soin: "Soin",
  boost: "Boost d'attaque",
  bouclier: "Bouclier d'équipe",
  drain: "Drain",
  etourdir: "Étourdissement",
};

export type Ability = { name: string; description: string; kind: AbilityKind; power: number; cost: number };
export type Stats = { pv: number; atk: number; def: number; vit: number };

export type Card = {
  id: string;
  groupId: string;
  ownerId: string;
  creatorId: string;
  subjectUserId?: string | null; // joueur du groupe qui apparaît sur la photo (peut supprimer la carte)
  subjectKind?: "pote" | "inconnu"; // pote = quelqu'un qu'on connaît (accord demandé), inconnu = croisé dans la rue
  strangerConsent?: boolean; // inconnu·e à qui on a demandé et qui a dit oui : bonus « culot », et la carte compte pour la chasse (src/engagement)
  nickname: string; // prénom ou surnom saisi par le joueur
  title: string; // titre inventé par l'IA
  type: CardType;
  rarity: RarityId;
  holo: boolean;
  stats: Stats;
  abilities: Ability[];
  flavor: string;
  traits: string[];
  lore?: string; // petite légende inventée par l'IA
  quote?: string; // réplique de combat
  weakness?: string; // point faible comique
  momentTags?: string[]; // ce qui a fait monter les chances de rareté
  serial: number;
  xp: number;
  wins: number;
  losses: number;
  photo?: string | null; // chemin dans le stockage privé
  reported?: boolean;
  aiSource: "cursor" | "gateway" | "secours";
  createdAt: number;
  // Collections partagées (src/collections)
  tags?: string[]; // tags normalisés « facette:valeur » (métier, action, tenue, lieu, objet)
  look?: string; // tenue et accessoires décrits par l'IA, sert à l'anti-doublon (jamais le corps ni le visage)
  samePersonAs?: string | null; // carte qui montre déjà la même personne : ne compte qu'une fois
};

// --- Progression -----------------------------------------------------------

export const MAX_LEVEL = 20;
export const levelFromXp = (xp: number) => Math.min(MAX_LEVEL, 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 25)));
export const xpForLevel = (lvl: number) => (lvl - 1) ** 2 * 25;
export function scaledStats(card: Pick<Card, "stats" | "xp" | "holo">): Stats {
  const lvl = levelFromXp(card.xp);
  const m = (1 + (lvl - 1) * 0.04) * (card.holo ? 1.05 : 1);
  return {
    pv: Math.round(card.stats.pv * m),
    atk: Math.round(card.stats.atk * m),
    def: Math.round(card.stats.def * m),
    vit: Math.round(card.stats.vit * m),
  };
}
export const cardPower = (c: Pick<Card, "stats" | "xp" | "holo">) => {
  const s = scaledStats(c);
  return Math.round(s.pv * 0.8 + s.atk * 1.2 + s.def + s.vit * 0.7);
};
export const collectionScore = (cards: Card[]) =>
  cards.reduce((sum, c) => sum + [1, 3, 8, 20, 50, 150][rarityIndex(c.rarity)] * (c.holo ? 2 : 1), 0);

// Pellicule : 5 photos max, une de plus toutes les 2 heures.
export const FILM_MAX = 5;
export const FILM_REGEN_MS = 2 * 60 * 60 * 1000;
export function currentFilms(films: number, filmsAt: number, now = Date.now()) {
  const gained = Math.floor((now - filmsAt) / FILM_REGEN_MS);
  if (films + gained >= FILM_MAX) return { films: FILM_MAX, filmsAt: now };
  return { films: films + gained, filmsAt: filmsAt + gained * FILM_REGEN_MS };
}
export const TRAIN_COST = (lvl: number) => 30 + lvl * 15;
export const TRAIN_XP = 60;

// --- Hasard déterministe ---------------------------------------------------

export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Génération d'une carte à partir de l'analyse IA -----------------------

export type Analysis = {
  refused?: boolean;
  refusalReason?: string;
  title: string;
  type: CardType;
  aura: number; // 1-10, charisme de la photo
  bias: { pv: number; atk: number; def: number; vit: number }; // 1-10 chacun
  abilities: { name: string; description: string; kind: AbilityKind }[];
  flavor: string;
  traits: string[];
  lore?: string;
  quote?: string;
  weakness?: string;
  momentTags?: string[];
  tags?: { facet: string; value: string }[]; // bruts, normalisés par src/collections
  look?: string;
};

export function rollRarity(aura: number, rand: () => number): RarityId {
  const a = Math.min(10, Math.max(1, aura || 5));
  const weights = RARITIES.map((r, i) => r.weight * Math.pow(a / 5, i * 0.55));
  const total = weights.reduce((x, y) => x + y, 0);
  let roll = rand() * total;
  for (let i = 0; i < RARITIES.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return RARITIES[i].id;
  }
  return "commune";
}

export function buildCardStats(analysis: Analysis, rarity: RarityId, rand: () => number): Stats {
  const budget = rarityOf(rarity).budget;
  const b = analysis.bias;
  const w = {
    pv: Math.max(1, b.pv) + rand() * 2,
    atk: Math.max(1, b.atk) + rand() * 2,
    def: Math.max(1, b.def) + rand() * 2,
    vit: Math.max(1, b.vit) + rand() * 2,
  };
  const sum = w.pv + w.atk + w.def + w.vit;
  const share = (k: keyof Stats) => Math.max(18, Math.round((w[k] / sum) * budget));
  return { pv: share("pv"), atk: share("atk"), def: share("def"), vit: share("vit") };
}

export function buildAbilities(analysis: Analysis, rarity: RarityId): Ability[] {
  const p = rarityOf(rarity).power;
  const list = (analysis.abilities || []).slice(0, 2);
  const basicKinds: AbilityKind[] = ["frappe", "drain"];
  const first = list[0] ?? { name: "Coup de coude", description: "Une attaque simple mais sincère.", kind: "frappe" as AbilityKind };
  const second = list[1] ?? { name: "Moment de gloire", description: "Tout le monde s'en souviendra.", kind: "zone" as AbilityKind };
  const k1: AbilityKind = basicKinds.includes(first.kind) ? first.kind : "frappe";
  const k2: AbilityKind = ABILITY_KINDS.includes(second.kind) ? second.kind : "zone";
  const special: Record<AbilityKind, number> = { frappe: 1.9, zone: 1.0, soin: 1.0, boost: 1, bouclier: 1, drain: 1.5, etourdir: 1.1 };
  return [
    { name: clip(first.name, 32), description: clip(first.description, 120), kind: k1, power: round2(1 * p), cost: 0 },
    { name: clip(second.name, 32), description: clip(second.description, 120), kind: k2, power: round2(special[k2] * p), cost: k2 === "frappe" || k2 === "drain" ? 2 : 3 },
  ];
}

const clip = (s: string, n: number) => String(s ?? "").trim().slice(0, n);
const round2 = (x: number) => Math.round(x * 100) / 100;

// --- Combat ----------------------------------------------------------------

export type Fighter = {
  key: string;
  side: 0 | 1;
  name: string;
  type: CardType;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  vit: number;
  energy: number;
  stunned: boolean;
  abilities: Ability[];
};
export type BattleEvent = {
  round: number;
  actor: string;
  target?: string;
  text: string;
  hp: Record<string, number>;
};
export type BattleResult = { winner: 0 | 1; events: BattleEvent[]; fighters: Omit<Fighter, "hp">[]; rounds: number };

type BattleCard = Pick<Card, "id" | "nickname" | "title" | "type" | "stats" | "xp" | "holo" | "abilities">;

export function simulateBattle(teamA: BattleCard[], teamB: BattleCard[], seed: number): BattleResult {
  const rand = rng(seed);
  const toFighter = (c: BattleCard, side: 0 | 1, i: number): Fighter => {
    const s = scaledStats(c);
    const hp = s.pv * 3;
    return { key: `${side}-${i}`, side, name: c.nickname || c.title, type: c.type, maxHp: hp, hp, atk: s.atk, def: s.def, vit: s.vit, energy: 0, stunned: false, abilities: c.abilities };
  };
  const fighters = [...teamA.map((c, i) => toFighter(c, 0, i)), ...teamB.map((c, i) => toFighter(c, 1, i))];
  const events: BattleEvent[] = [];
  const hpSnap = () => Object.fromEntries(fighters.map((f) => [f.key, Math.max(0, Math.round(f.hp))]));
  const alive = (side: 0 | 1) => fighters.filter((f) => f.side === side && f.hp > 0);
  const log = (round: number, actor: Fighter, text: string, target?: Fighter) =>
    events.push({ round, actor: actor.key, target: target?.key, text, hp: hpSnap() });

  const damage = (att: Fighter, def: Fighter, power: number) => {
    const base = (att.atk * att.atk) / (att.atk + def.def);
    const mult = typeMultiplier(att.type, def.type);
    const crit = rand() < 0.1 ? 1.5 : 1;
    const dmg = Math.max(1, Math.round(base * power * mult * crit * (0.9 + rand() * 0.2) * 1.4));
    def.hp -= dmg;
    const notes = [crit > 1 ? "coup critique" : "", mult > 1 ? "super efficace" : mult < 1 ? "peu efficace" : ""].filter(Boolean).join(", ");
    return { dmg, notes };
  };

  let round = 0;
  while (alive(0).length && alive(1).length && round < 30) {
    round++;
    const order = fighters.filter((f) => f.hp > 0).sort((a, b) => b.vit * (0.85 + rand() * 0.3) - a.vit * (0.85 + rand() * 0.3));
    for (const f of order) {
      if (f.hp <= 0) continue;
      const enemies = alive(f.side === 0 ? 1 : 0);
      const allies = alive(f.side);
      if (!enemies.length) break;
      if (f.stunned) {
        f.stunned = false;
        log(round, f, `${f.name} est étourdi·e et passe son tour.`);
        continue;
      }
      f.energy += 1;
      const special = f.abilities[1];
      const useSpecial = special && f.energy >= special.cost;
      const ab = useSpecial ? special : f.abilities[0];
      if (useSpecial) f.energy = 0;
      // cible : l'ennemi le plus abîmé, avec un peu de hasard
      const target = enemies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[rand() < 0.7 ? 0 : Math.floor(rand() * enemies.length)];
      switch (ab.kind) {
        case "frappe": {
          const { dmg, notes } = damage(f, target, ab.power);
          log(round, f, `${f.name} utilise ${ab.name} sur ${target.name} : −${dmg} PV${notes ? ` (${notes})` : ""}.`, target);
          break;
        }
        case "drain": {
          const { dmg, notes } = damage(f, target, ab.power);
          const heal = Math.round(dmg * 0.5);
          f.hp = Math.min(f.maxHp, f.hp + heal);
          log(round, f, `${f.name} draine ${target.name} avec ${ab.name} : −${dmg} PV, +${heal} PV récupérés${notes ? ` (${notes})` : ""}.`, target);
          break;
        }
        case "zone": {
          const parts = enemies.map((e) => `${e.name} −${damage(f, e, ab.power * 0.6).dmg}`);
          log(round, f, `${f.name} déclenche ${ab.name} sur toute l'équipe adverse : ${parts.join(", ")}.`);
          break;
        }
        case "soin": {
          const ally = allies.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
          const heal = Math.round(f.atk * ab.power * 1.6);
          ally.hp = Math.min(ally.maxHp, ally.hp + heal);
          log(round, f, `${f.name} utilise ${ab.name} : ${ally.name} récupère ${heal} PV.`, ally);
          break;
        }
        case "boost": {
          for (const a of allies) a.atk = Math.round(a.atk * (1 + 0.2 * ab.power));
          log(round, f, `${f.name} lance ${ab.name} : l'attaque de son équipe grimpe.`);
          break;
        }
        case "bouclier": {
          for (const a of allies) a.def = Math.round(a.def * (1 + 0.25 * ab.power));
          log(round, f, `${f.name} lance ${ab.name} : la défense de son équipe grimpe.`);
          break;
        }
        case "etourdir": {
          const { dmg } = damage(f, target, ab.power * 0.6);
          const stun = rand() < 0.45;
          if (stun) target.stunned = true;
          log(round, f, `${f.name} utilise ${ab.name} sur ${target.name} : −${dmg} PV${stun ? ", et l'étourdit" : ""}.`, target);
          break;
        }
      }
      if (target.hp <= 0) log(round, target, `${target.name} est K.O. !`);
    }
  }
  let winner: 0 | 1;
  if (!alive(1).length) winner = 0;
  else if (!alive(0).length) winner = 1;
  else {
    const ratio = (side: 0 | 1) => fighters.filter((f) => f.side === side).reduce((s, f) => s + Math.max(0, f.hp) / f.maxHp, 0);
    winner = ratio(0) >= ratio(1) ? 0 : 1;
  }
  return { winner, events, rounds: round, fighters: fighters.map(({ hp, ...rest }) => rest) };
}

export function eloUpdate(a: number, b: number, aWon: boolean, k = 32) {
  const expected = 1 / (1 + 10 ** ((b - a) / 400));
  const delta = Math.round(k * ((aWon ? 1 : 0) - expected));
  return { a: a + delta, b: b - delta, delta };
}

// --- Adversaires d'entraînement -------------------------------------------

const BOT_NAMES: [string, string, CardType][] = [
  ["Le Videur", "Gardien de l'entrée", "Chill"],
  ["DJ Fantôme", "Platines hantées", "Nocturne"],
  ["La Tornade", "Piste de danse en feu", "Danseur"],
  ["Monsieur Kebab", "Dernier arrêt de la nuit", "Gourmand"],
  ["Le Philosophe", "Débat à 4 h du mat'", "Stratège"],
  ["L'Inconnu·e", "Personne ne l'a invité·e", "Chaos"],
  ["Le Crooner", "Karaoké sans pitié", "Charmeur"],
  ["La Fusée", "Arrive toujours en retard", "Ambianceur"],
];
export const BOT_LEVELS = [
  { id: "facile", label: "Échauffement", rarity: "commune" as RarityId, xp: 0, reward: 10 },
  { id: "moyen", label: "Soirée qui monte", rarity: "rare" as RarityId, xp: 150, reward: 20 },
  { id: "dur", label: "After légendaire", rarity: "epique" as RarityId, xp: 500, reward: 35 },
];
export function botTeam(level: (typeof BOT_LEVELS)[number], seed: number): BattleCard[] {
  const rand = rng(seed);
  const picks = [...BOT_NAMES].sort(() => rand() - 0.5).slice(0, 3);
  return picks.map(([name, title, type], i) => {
    const analysis: Analysis = {
      title,
      type,
      aura: 5,
      bias: { pv: 3 + rand() * 6, atk: 3 + rand() * 6, def: 3 + rand() * 6, vit: 3 + rand() * 6 },
      abilities: [
        { name: "Bousculade", description: "", kind: "frappe" },
        { name: "Coup de théâtre", description: "", kind: ABILITY_KINDS[Math.floor(rand() * ABILITY_KINDS.length)] },
      ],
      flavor: "",
      traits: [],
    };
    return {
      id: `bot-${i}`,
      nickname: name,
      title,
      type,
      stats: buildCardStats(analysis, level.rarity, rand),
      abilities: buildAbilities(analysis, level.rarity),
      xp: level.xp,
      holo: false,
    };
  });
}
