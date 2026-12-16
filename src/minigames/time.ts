import { MINIGAMES as C } from "./config.ts";

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: C.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

function parts(ms: number) {
  const p: Record<string, string> = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/**
 * Journée de jeu au format AAAA-MM-JJ. Elle se termine à 6 h (heure de Paris) :
 * une partie jouée à 3 h du matin appartient à la veille.
 * Même calcul que `gameDayKey` des modules économie et engagement, pour que « aujourd'hui »
 * veuille dire la même chose partout dans le jeu.
 */
export function gameDayKey(ms: number): string {
  return parts(ms - C.dayCutoffHour * HOUR).date;
}

/** Semaine ISO de la journée de jeu, par exemple « 2026-W51 ». */
export function gameWeekKey(ms: number): string {
  const [y, m, d] = gameDayKey(ms).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Journée de jeu précédente. */
export function previousDayKey(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Heure locale (Paris) de l'instant donné. */
export function localHour(ms: number): number {
  return parts(ms).hour;
}
