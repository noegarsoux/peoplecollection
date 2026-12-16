import { randomBytes } from "node:crypto";

/** Identifiant aléatoire URL-safe. */
export const newId = (prefix: string): string => `${prefix}_${randomBytes(9).toString("base64url")}`;

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sans 0/O/1/I

/** Code court lisible, à dicter en soirée. */
export function shortCode(length = 6): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

/** Jeton long et non devinable (liens de revendication). */
export const secretToken = (): string => randomBytes(24).toString("base64url");

/** Semaine ISO, ex. « 2026-W51 ». */
export function isoWeek(ts: number): string {
  const d = new Date(ts);
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return input.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export const unique = <T>(xs: T[]): T[] => [...new Set(xs)];
