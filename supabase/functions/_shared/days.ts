import type { Period } from './kpis.ts';

// Days are written YYYY-MM-DD and months YYYY-MM, as in the database: they sort as text and belong to no time zone.

export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** The day `by` days later, or earlier if it is negative. */
export const moveDay = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);

/** The day of a moment in a time zone. Without one, or with one nobody knows, in Bogotá. */
export function dayAt(moment: string | Date, timezone: string | null): string {
  const say = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment));
  try { return say(timezone ?? 'America/Bogota'); } catch { return say('America/Bogota'); }
}

export function moveMonth(month: string, by: number): string {
  const first = new Date(`${month}-01`);
  first.setUTCMonth(first.getUTCMonth() + by);
  return first.toISOString().slice(0, 7);
}

/** The first and last day of a month. */
export const daysOf = (month: string) => ({ from: `${month}-01`, to: moveDay(`${moveMonth(month, 1)}-01`, -1) });

/** All the days that the screens of a month need. The same ones all month long, so the copy on the device is still good the day after with no connection. */
export const aroundMonth = (month: string): Period => ({ from: `${moveMonth(month, -2)}-01`, to: moveDay(daysOf(month).to, 6) });
