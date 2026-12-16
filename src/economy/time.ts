import { ECONOMY as C } from './config';

const HOUR = 3_600_000;
export const MINUTE = 60_000;
export const DAY = 24 * HOUR;

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: C.timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

function parts(ms: number) {
  const p: Record<string, string> = {};
  for (const { type, value } of fmt.formatToParts(new Date(ms))) p[type] = value;
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Heure locale (Paris) de l'instant donné. */
export function localHour(ms: number): number {
  return parts(ms).hour;
}

/**
 * Journée de jeu au format YYYY-MM-DD.
 * Elle se termine à 6h du matin : une photo prise à 3h appartient à la veille.
 */
export function gameDayKey(ms: number): string {
  return parts(ms - C.dayCutoffHour * HOUR).date;
}

/** Semaine ISO de la journée de jeu, ex. "2026-W51". */
export function gameWeekKey(ms: number): string {
  const [y, m, d] = gameDayKey(ms).split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dow = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dow);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / DAY + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Nombre de jours de jeu entre deux clés YYYY-MM-DD. */
export function daysBetween(a: string, b: string): number {
  const toUtc = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / DAY);
}

/** Vrai pendant le "Mode soirée" (21h-5h, heure de Paris). */
export function isSoiree(ms: number): boolean {
  const h = localHour(ms);
  const { startHour, endHour } = C.soiree;
  return h >= startHour || h < endHour;
}

/** Vrai entre 5h et 6h : la fin de soirée des vrais. */
export function isAfterHours(ms: number): boolean {
  const h = localHour(ms);
  return h >= C.soiree.endHour && h < C.dayCutoffHour;
}
