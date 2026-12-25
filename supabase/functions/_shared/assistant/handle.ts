import { daysBetween, moveDay } from '../days.ts';
import { masked } from '../masked.ts';
import { attend } from './attend.ts';
import { replyTo } from './loop.ts';
import { RESERVE_MICROS } from './meter.ts';
import { readBusiness } from './read.ts';
import { type Asked, type Fetch, MOST_ANSWER, MOST_TEXT, MOST_TURNS } from './types.ts';

const PATIENCE_MS = 20_000;
/** The longest message with its turns fits twice. */
const MOST_BODY = 40_000;

const isText = (value: unknown, least: number, most: number): value is string => typeof value === 'string' && value.trim().length >= least && value.length <= most;
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && moveDay(value, 0) === value;

/** What was asked, or null if it isn't something the app sends. */
function read(body: string, now: Date): Asked | null {
  if (body.length > MOST_BODY) return null;
  let given: unknown;
  try { given = JSON.parse(body); } catch { return null; }
  if (typeof given !== 'object' || given === null) return null;
  const { text, turns, place, product, locale, today } = given as Record<string, unknown>;
  if (!isText(text, 1, MOST_TEXT) || (locale !== 'es' && locale !== 'en') || typeof place !== 'string' || !/^\/[a-z/]{0,40}$/.test(place)) return null;
  if (product !== null && (typeof product !== 'string' || !/^[0-9a-f-]{36}$/i.test(product))) return null;
  // It is their day, which at most is the one before or after.
  if (!isDay(today) || Math.abs(daysBetween(now.toISOString().slice(0, 10), today)) > 1) return null;
  if (!Array.isArray(turns) || turns.length > MOST_TURNS) return null;
  const read = turns.map((turn: unknown) => {
    const { asked, answered } = (turn ?? {}) as Record<string, unknown>;
    return isText(asked, 1, MOST_TEXT) && isText(answered, 0, MOST_ANSWER) ? { asked: masked(asked), answered: masked(answered) } : null;
  });
  return read.includes(null) ? null : { text: masked(text), turns: read.filter((turn) => turn !== null), place, product, locale, today };
}

/** One message, from the browser to the answer. */
export const handle = (request: Request, setting: (name: string) => string, fetch: Fetch): Promise<Response> => attend(request, setting, fetch, {
  what: 'message', reserve: RESERVE_MICROS, patience: PATIENCE_MS,
  read: (body) => read(body, new Date()),
  work: (asked, { keys, url, headers, ...provider }) => replyTo(asked, () => readBusiness(asked.today, { fetch, url, headers, signal: provider.signal }), keys, provider),
});
