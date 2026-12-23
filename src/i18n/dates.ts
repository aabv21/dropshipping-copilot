import { type Locale, REGION } from '../../supabase/functions/_shared/locale.ts';

// Days are written YYYY-MM-DD and months YYYY-MM, as in the database: they sort as text and belong to no time zone.

/** The day it is on this device. */
export const dayOf = (moment: Date | string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment));

const write = (day: string, locale: Locale, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(REGION[locale], { ...options, timeZone: 'UTC' }).format(new Date(day));

export const dayName = (day: string, locale: Locale) => write(day, locale, { day: 'numeric', month: 'long' });
export const weekdayName = (day: string, locale: Locale) => write(day, locale, { weekday: 'long', day: 'numeric', month: 'long' });
export const monthName = (month: string, locale: Locale) => write(`${month}-01`, locale, { month: 'long', year: 'numeric' });
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** The day `by` days later, or earlier if it is negative. */
export const moveDay = (day: string, by: number) => new Date(Date.parse(day) + by * 86_400_000).toISOString().slice(0, 10);

export function moveMonth(month: string, by: number): string {
  const first = new Date(`${month}-01`);
  first.setUTCMonth(first.getUTCMonth() + by);
  return first.toISOString().slice(0, 7);
}

/** The first and last day of a month. */
export const daysOf = (month: string) => ({ from: `${month}-01`, to: moveDay(`${moveMonth(month, 1)}-01`, -1) });
