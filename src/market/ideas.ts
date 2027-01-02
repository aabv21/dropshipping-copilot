import { simple } from '../import/table.ts';

/** Where a list was copied from. The same ones the table accepts. */
export const PAGES = ['mercadolibre', 'tiktok', 'amazon', 'trends', 'other'] as const;
export type IdeaPage = (typeof PAGES)[number];
/** The links to those are of the United States, so their names are in English. */
export const isAbroad = (page: IdeaPage) => page === 'tiktok' || page === 'amazon' || page === 'trends';
/** What a page had on a day, in its order. */
export interface IdeaList { page: IdeaPage; day: string; names: string[] }
/** `since` is the first day of all the lists in a row that have it. Without it, the list before didn't. */
export interface Idea { name: string; since: string | null }
/** The last list of a page. `before` is the day of the one it is compared with, if there is one. */
export interface Compared { page: IdeaPage; day: string; before: string | null; ideas: Idea[] }

/** The most the table keeps in one list. */
export const MOST_NAMES = 200;
/** As long as the name of a product. */
const LONGEST = 120;
/** A page writes the same label beside many names, like "the one that grew most". A product that is in each of its lists is there fewer times. */
const LABEL_TIMES = 5;

/** Bullets, emojis and any other sign before the name. */
const SIGNS = /^[^\p{L}\p{N}#([]+/u;
/** The place in the list: "1.", "(1)", "#1", "1 -" or a number in a box. Not a number that the name starts with, like "1.5 litros" or "360°". */
const PLACE = /^(?:#\s?\d{1,3}(?:[.):\s-]+|$)|\d[\d\uFE0F\u20E3]*\u20E3|[([]?\d{1,3}\s?[.)\]:][ºª]?(?!\d)|\d{1,3}\s[-–]\s)/;
/** A number with no sign of being the place: "1 Termo", but "3 en 1 cargador" too. */
const NUMBER = /^\s*(\d{1,3})\s?[º°ª]?\s+(?=\S)/;
/** With a number, they are a price. Alone, they can be a word of a name. */
const CURRENCY = /\b(?:USD?|COP|pesos)\b/gi;
// NOTE: what these pages write of each product, as far as it is known: no program can look at them. A line that gets through is one more name, which the person can delete.
const ABOUT = /^(?:sales rank\b|\d[.,]\d (?:out of|de) 5\b|\d+ (?:hour|day)s? ago$|hace \d+ (?:hora|día)s?$)/i;
/** What goes around the lists of Amazon and Google Trends: titles, columns and buttons. */
const AROUND = new Set([
  'amazon movers & shakers', 'any department', 'previous page', 'next page', 'página anterior', 'página siguiente', 'back to top',
  'trends', 'explore', 'trending now', 'all categories', 'search trends', 'search volume', 'started', 'trend breakdown', 'active', 'rows per page',
]);
/** The same with a number inside, and the names of the icons, which are copied as text: "arrow_upward". */
const AROUND_TOO = [/^[a-z]+_[a-z_]+$/, /^our biggest gainers\b/i, /^\d+ offers? from\b/i, /^past \d+ (?:hours|days)$/i, /^lasted \d+ [a-z]+$/i, /^\d+ more$/i, /^\d+\s?[-–]\s?\d+ of \d+$/i];
const isAround = (text: string) => AROUND.has(text.toLowerCase()) || AROUND_TOO.some((one) => one.test(text));
const isName = (text: string) => /\p{L}.*\p{L}/u.test(/\d/.test(text) ? text.replace(CURRENCY, '') : text) && !/^https?:/i.test(text) && !ABOUT.test(text) && !isAround(text);

/** The names in what a person copied from a page, one in each line, each one once. */
export function namesIn(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const numbers = lines.flatMap((line) => NUMBER.exec(line)?.[1] ?? []).map(Number);
  const isCount = numbers.length > 2 && numbers.every((n, at) => n === (numbers[0] ?? 0) + at);
  const found = new Map<string, { name: string; times: number }>();
  for (const line of lines) {
    const cell = (isCount ? line.replace(NUMBER, '') : line).split('\t').map((one) => one.replace(SIGNS, '').replace(PLACE, '').replace(SIGNS, '').replace(/\s+/g, ' ').replace(/["'”» ]+$/, '')).find(isName);
    if (cell === undefined) continue;
    // Half an emoji at the end isn't text, and the database refuses it.
    const name = cell.slice(0, LONGEST).replace(/[\uD800-\uDBFF]$/, '').trim();
    const before = found.get(simple(name));
    if (before === undefined) found.set(simple(name), { name, times: 1 });
    else before.times += 1;
  }
  return [...found.values()].filter(({ times }) => times < LABEL_TIMES).map(({ name }) => name);
}

/** The last list of each page beside the ones before it, the newest first. */
export function compareLists(lists: readonly IdeaList[]): Compared[] {
  const newest = [...lists].sort((a, b) => b.day.localeCompare(a.day));
  return newest.filter(({ page }, at) => newest.findIndex((list) => list.page === page) === at).map((last) => {
    const older = newest.filter((list) => list !== last && list.page === last.page).map(({ day, names }) => ({ day, names: new Set(names.map(simple)) }));
    const ideas = last.names.map((name) => {
      const gone = older.findIndex(({ names }) => !names.has(simple(name)));
      return { name, since: older[(gone === -1 ? older.length : gone) - 1]?.day ?? null };
    });
    return { page: last.page, day: last.day, before: older[0]?.day ?? null, ideas };
  });
}
