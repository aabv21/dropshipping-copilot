import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { daysOf, moveDay, moveMonth } from '../i18n/dates.ts';

const WEEKS = 8;

/** The last eight weeks, from Monday to Sunday, up to the one with this day. */
export function weeksUpTo(day: string): Period[] {
  const monday = moveDay(day, -((new Date(day).getUTCDay() + 6) % 7));
  return Array.from({ length: WEEKS }, (_, index) => moveDay(monday, (index + 1 - WEEKS) * 7)).map((from) => ({ from, to: moveDay(from, 6) }));
}

/** What to compare a month with: the one before it, or its same days if this one isn't over. */
export function stretchBefore(month: string, today: string): Period {
  const before = daysOf(moveMonth(month, -1));
  const sameDay = `${before.from.slice(0, 7)}${today.slice(7)}`;
  return month === today.slice(0, 7) && sameDay < before.to ? { ...before, to: sameDay } : before;
}

/** All the days that the screens of a month need. The same ones all month long, so the copy on the device is still good the day after with no connection. */
export const aroundMonth = (month: string): Period => ({ from: `${moveMonth(month, -2)}-01`, to: moveDay(daysOf(month).to, 6) });
