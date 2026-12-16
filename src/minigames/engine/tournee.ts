/**
 * La Tournée : jeu de table pour tout le groupe, sur un seul téléphone.
 *
 * On pioche une carte du groupe. Son type choisit la règle, sa rareté le nombre de gorgées
 * (trois au maximum). Être pioché n'est jamais une punition : la personne de la carte, si elle
 * est à table, distribue une gorgée au lieu d'en prendre.
 * Version sans alcool : les gorgées deviennent des points de gage.
 */
import { rarityIndex, rarityOf } from "../../../lib/game.ts";
import { MINIGAMES as C } from "../config.ts";
import { ACCUSATIONS, CATEGORIES, TOURNEE, TOURNEE_RULES, fill, plural } from "../copy.ts";
import type { TourneeRule } from "../copy.ts";
import type { Card } from "../types.ts";
import type { Rand } from "../util.ts";
import { pick, shuffle } from "../util.ts";

export type TourneePlayer = { name: string; uid?: string | null };

export type TourneeDraw = {
  cardId: string;
  player: number;
  ruleId: string;
  title: string;
  text: string;
  sips: number;
  /** Joueur qui touche ses « droits à l'image » : c'est lui sur la carte. */
  royaltiesTo: number | null;
  /** La carte est Légendaire ou Mythique : le joueur gagne un joker. */
  joker: boolean;
  extras: string[];
};

const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/** Gorgées selon la rareté : 1, 1, 2, 2, 3, 3. */
export function sipsFor(card: Pick<Card, "rarity">): number {
  return Math.min(C.apero.maxSipsPerRule, 1 + Math.floor(rarityIndex(card.rarity) / 2));
}

export const unit = (n: number, soft: boolean) => (soft ? plural(n, "point de gage", "points de gage") : plural(n, "gorgée"));

/** Joueur à table qui correspond à la personne de la carte, s'il y en a un. */
export function playerOnCard(card: Pick<Card, "subjectUserId" | "nickname">, players: readonly TourneePlayer[]): number | null {
  const byUid = card.subjectUserId ? players.findIndex((p) => p.uid && p.uid === card.subjectUserId) : -1;
  if (byUid >= 0) return byUid;
  if (card.subjectUserId) return null;
  const byName = players.findIndex((p) => !p.uid && norm(p.name) === norm(card.nickname));
  return byName >= 0 ? byName : null;
}

export type TourneeMemory = {
  /** Dernière règle tirée pour chaque type, pour ne pas servir deux fois la même d'affilée. */
  lastRule: Record<string, string>;
  usedCategories: string[];
  usedAccusations: string[];
};

export const newMemory = (): TourneeMemory => ({ lastRule: {}, usedCategories: [], usedAccusations: [] });

function freshOf(rand: Rand, all: readonly string[], used: string[]): string {
  const left = all.filter((x) => !used.includes(x));
  const chosen = pick(rand, left.length ? left : all);
  if (!left.length) used.length = 0;
  used.push(chosen);
  return chosen;
}

/** Tire la règle d'une carte pour le joueur dont c'est le tour. Modifie `memory`. */
export function drawTournee(card: Card, players: readonly TourneePlayer[], player: number, rand: Rand, soft: boolean, memory: TourneeMemory): TourneeDraw {
  const rules: TourneeRule[] = TOURNEE_RULES[card.type] ?? TOURNEE_RULES.Chaos;
  const options = rules.filter((r) => r.id !== memory.lastRule[card.type]);
  const rule = pick(rand, options.length ? options : rules);
  memory.lastRule[card.type] = rule.id;

  const sips = sipsFor(card);
  const joueur = players[player]?.name ?? "?";
  let tirage = "";
  if (rule.draw === "categorie") tirage = freshOf(rand, CATEGORIES, memory.usedCategories);
  if (rule.draw === "accusation") tirage = freshOf(rand, ACCUSATIONS, memory.usedAccusations);
  if (rule.draw === "hasard") tirage = pick(rand, players).name;

  const royaltiesTo = playerOnCard(card, players);
  const joker = rarityIndex(card.rarity) >= 4;
  // Les textes sont écrits en version apéro, puis traduits d'un bloc pour la version sans alcool.
  const voice = (t: string) => (soft ? softened(t) : t);
  const extras: string[] = [];
  if (royaltiesTo !== null) extras.push(voice(fill(TOURNEE.royalties, { carte: players[royaltiesTo].name })));
  if (joker) extras.push(voice(fill(TOURNEE.joker, { rarity: rarityOf(card.rarity).label, joueur })));
  if (card.holo) extras.push(voice(fill(TOURNEE.holo, { joueur })));

  const text = voice(fill(rule.text, { joueur, carte: card.nickname, n: unit(sips, false), tirage }));
  return { cardId: card.id, player, ruleId: rule.id, title: rule.title, text, sips, royaltiesTo, joker, extras };
}

/** Version sans alcool d'un texte de règle. */
export function softened(text: string): string {
  return text
    .replace(/(\d+) gorgées/g, "$1 points de gage")
    .replace(/1 gorgée/g, "1 point de gage")
    .replace(/[Uu]ne gorgée/g, (m) => (m[0] === "U" ? "Un point de gage" : "un point de gage"))
    .replace(/gorgées/g, "points de gage")
    .replace(/gorgée/g, "point de gage")
    .replace(/lève son verre à/g, "salue")
    .replace(/boit/g, "prend un point")
    .replace(/trinquent/g, "prennent un point")
    .replace(/a trinqué/g, "a pris");
}

/** Paquet de la partie : toutes les cartes du groupe, mélangées. */
export function tourneeDeck(cards: readonly Card[], rand: Rand): string[] {
  return shuffle(cards, rand).map((c) => c.id);
}
