// Anti-doublon à la capture, sans biométrie.
//
// À la génération, l'IA décrit la TENUE et les ACCESSOIRES de la personne (champ `look`, voir extract.ts),
// jamais son corps ni son visage. Quand un joueur reprend quelqu'un sous un autre angle quelques minutes
// plus tard, la tenue est la même : on rattache la nouvelle carte à l'ancienne (`samePersonAs`), et la
// personne ne compte qu'une fois dans les collections et les objectifs. La carte reste dans la collection
// du joueur, elle ne fait juste pas avancer le compteur.
import { COLLECTIONS } from "./config";
import type { CardLike } from "./engine";
import { norm } from "./normalize";

const STOP = new Set(["avec", "et", "sur", "dans", "pour", "par", "tres", "porte", "tient", "main", "personne", "photo"]);

export function lookWords(look: string | null | undefined): Set<string> {
  return new Set(norm(look ?? "").split(" ").filter((w) => w.length > 2 && !STOP.has(w)));
}

export function similarity(a: Set<string>, b: Set<string>) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Carte récente du même joueur qui montre probablement la même personne, ou null. */
export function findSamePerson(card: CardLike, recent: CardLike[], cfg = COLLECTIONS): CardLike | null {
  const words = lookWords(card.look);
  if (words.size < cfg.dedupeMinWords) return null;
  let best: { c: CardLike; s: number } | null = null;
  for (const c of recent) {
    if (c.id === card.id || c.creatorId !== card.creatorId) continue;
    if (Math.abs(card.createdAt - c.createdAt) > cfg.dedupeWindowHours * 3_600_000) continue;
    // deux membres tagués différents ne sont jamais la même personne ; même membre : déjà fusionné ailleurs
    if (card.subjectUserId && c.subjectUserId) continue;
    const s = similarity(words, lookWords(c.look));
    if (s >= cfg.dedupeMinSimilarity && (!best || s > best.s)) best = { c, s };
  }
  return best?.c ?? null;
}
