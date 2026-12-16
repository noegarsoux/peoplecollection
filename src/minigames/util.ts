import { rng } from "../../lib/game.ts";

/** Hachage FNV-1a 32 bits : transforme une chaîne en graine. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0 || 1;
}

/** Graine imprévisible (tirages serveur dont dépendent des jetons). */
export function secretSeed(): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0] >>> 1 || 1;
}

/** Identifiant court et imprévisible. */
export function randomId(prefix: string): string {
  const a = new Uint32Array(3);
  globalThis.crypto.getRandomValues(a);
  return prefix + Array.from(a, (n) => n.toString(36)).join("").slice(0, 16);
}

export type Rand = () => number;
export const randomOf = (seed: number): Rand => rng(seed);

export const int = (rand: Rand, n: number) => Math.floor(rand() * n);
export const pick = <T>(rand: Rand, list: readonly T[]): T => list[int(rand, list.length)];

/** Mélange de Fisher-Yates : sans biais, et sans toucher au tableau d'origine. */
export function shuffle<T>(list: readonly T[], rand: Rand): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(rand, i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
export const round2 = (x: number) => Math.round(x * 100) / 100;

/** Regroupe par clé en gardant l'ordre d'apparition. */
export function groupBy<T>(list: readonly T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of list) {
    const k = key(x);
    const cur = out.get(k);
    if (cur) cur.push(x);
    else out.set(k, [x]);
  }
  return out;
}

/** Texte saisi par un joueur : espaces resserrés, longueur bornée, pas de caractères de contrôle. */
export function cleanText(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
