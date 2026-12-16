import { ENGAGEMENT as C } from "./config";

// Mêmes règles que src/economy/time.ts (fil économie). À fusionner quand les deux modules sont sur main.

const HOUR = 3_600_000;
export const MINUTE = 60_000;
export const DAY = 24 * HOUR;

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: C.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function parts(ms: number) {
  const p: Record<string, string> = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

export const localHour = (ms: number) => parts(ms).hour;
export const localTime = (ms: number) => {
  const p = parts(ms);
  return `${p.hour}h${String(p.minute).padStart(2, "0")}`;
};

/** Journée de jeu YYYY-MM-DD : une photo prise à 3h appartient à la veille. */
export const gameDayKey = (ms: number) => parts(ms - C.dayCutoffHour * HOUR).date;

export function gameWeekKey(ms: number): string {
  const [y, m, d] = gameDayKey(ms).split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function daysBetween(a: string, b: string): number {
  const toUtc = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / DAY);
}

export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Vrai pendant le mode soirée (21h-5h, heure de Paris). */
export function isSoiree(ms: number): boolean {
  const h = localHour(ms);
  return h >= C.soiree.startHour || h < C.soiree.endHour;
}

/** La soirée d'un jour de jeu = les instants de ce jour de jeu qui tombent en mode soirée. */
export const inSoireeOf = (ms: number, day: string) => gameDayKey(ms) === day && isSoiree(ms);

/** Dernière soirée commencée (celle en cours si on est en soirée). */
export function lastSoireeDay(now: number): { day: string; live: boolean } {
  const day = gameDayKey(now);
  if (isSoiree(now)) return { day, live: true };
  return { day: shiftDay(day, -1), live: false };
}
