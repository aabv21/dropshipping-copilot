import { moveDay } from '../../supabase/functions/_shared/days.ts';
import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { type Locale, REGION } from '../../supabase/functions/_shared/locale.ts';

export { daysOf, moveDay, moveMonth } from '../../supabase/functions/_shared/days.ts';

// How days and months are said. What moves them is in _shared/days.ts.

/** The day it is on this device. */
export const dayOf = (moment: Date | string) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment));

const write = (day: string, locale: Locale, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(REGION[locale], { ...options, timeZone: 'UTC' }).format(new Date(day));

const yearOf = (day: string): Intl.DateTimeFormatOptions => (day.slice(0, 4) === dayOf(new Date()).slice(0, 4) ? {} : { year: 'numeric' });

export const dayName = (day: string, locale: Locale) => write(day, locale, { day: 'numeric', month: 'long' });
/** The year only when it isn't this one, as `monthSaid`. */
export const daySaid = (day: string, locale: Locale) => write(day, locale, { day: 'numeric', month: 'long', ...yearOf(day) });
export const weekdayName = (day: string, locale: Locale) => write(day, locale, { weekday: 'long', day: 'numeric', month: 'long', ...yearOf(day) });
/** 0 for Monday, 6 for Sunday. */
export const weekdayOf = (day: string) => (new Date(day).getUTCDay() + 6) % 7;
/** The letter of a weekday, for the top of a calendar. 1 January 2024 was a Monday. */
export const weekdayLetter = (weekday: number, locale: Locale) => write(moveDay('2024-01-01', weekday), locale, { weekday: 'narrow' }).toLocaleUpperCase();
export const monthName = (month: string, locale: Locale) => write(`${month}-01`, locale, { month: 'long', year: 'numeric' });
/** As it is said: the year only when it isn't this one. */
export const monthSaid = (month: string, locale: Locale) => write(`${month}-01`, locale, { month: 'long', ...yearOf(month) });
/** "7–13 de diciembre". */
export const daysName = ({ from, to }: Period, locale: Locale) =>
  new Intl.DateTimeFormat(REGION[locale], { day: 'numeric', month: 'long', timeZone: 'UTC' }).formatRange(new Date(from), new Date(to));
/** "7 dic", for where there is hardly any room. */
export const dayShort = (day: string, locale: Locale) =>
  new Intl.DateTimeFormat(REGION[locale], { day: 'numeric', month: 'short', timeZone: 'UTC' }).formatToParts(new Date(day)).flatMap(({ type, value }) => (type === 'literal' ? [] : value)).join(' ');
/** "lun 7", for a day of the week in a strip. */
export const dayTiny = (day: string, locale: Locale) => `${write(day, locale, { weekday: 'short' }).replace('.', '')} ${String(Number(day.slice(-2)))}`;
/** "1 h 30 min". */
export function durationName(minutes: number, locale: Locale): string {
  const say = (value: number, unit: 'hour' | 'minute') => (value === 0 ? [] : [new Intl.NumberFormat(REGION[locale], { style: 'unit', unit }).format(value)]);
  return [...say(Math.floor(minutes / 60), 'hour'), ...say(minutes % 60, 'minute')].join(' ');
}
export const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
