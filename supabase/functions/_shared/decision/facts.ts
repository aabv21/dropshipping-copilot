export type Trend = 'up' | 'same' | 'down' | 'none';

/** What someone, or the app, saw on one page on one day. Local prices are in whole pesos. */
export type Observation = { day: string } & (
  | { source: 'trends_origin' | 'trends_here'; trend: Trend }
  | { source: 'amazon'; rank: 'best' | 'listed' | 'none' }
  | { source: 'tiktok'; found: boolean }
  | { source: 'offers_here'; offers: number; low: number | null; high: number | null }
  | { source: 'ads_here'; ads: number }
);
export type Source = Observation['source'];
/** The pages of a check. */
export const SOURCES = ['trends_origin', 'trends_here', 'amazon', 'tiktok', 'offers_here', 'ads_here'] as const satisfies readonly Source[];
export type Latest = { [S in Source]?: Observation & { source: S } };

/** After this many days what was seen may no longer be true, so it stops counting. */
export const FRESH_DAYS = 14;
/** The same page this many days apart is two looks, not one: the product didn't just have a good day. */
const APART_DAYS = 7;

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
export const isFresh = ({ day }: Pick<Observation, 'day'>, today: string) => daysBetween(day, today) <= FRESH_DAYS;

/** The last look at each page, only while it counts. */
export function latest(observations: readonly Observation[], today: string): Latest {
  const inOrder = observations.filter((seen) => isFresh(seen, today)).sort((a, b) => a.day.localeCompare(b.day));
  return Object.fromEntries(inOrder.map((seen) => [seen.source, seen]));
}

/** On a page of the origin, and the product is there. */
function isFoundAbroad(seen: Observation): boolean {
  if (seen.source === 'trends_origin') return seen.trend !== 'none';
  if (seen.source === 'amazon') return seen.rank !== 'none';
  return seen.source === 'tiktok' && seen.found;
}

export type Evidence = 'weak' | 'medium' | 'strong';

/** How solid what we know is, not how good it looks. Here, that nobody sells it is also something known. */
export function evidence(observations: readonly Observation[], today: string): Evidence {
  const seen = Object.values(latest(observations, today));
  const abroad = seen.filter(isFoundAbroad);
  const here = seen.filter(({ source }) => source.endsWith('_here')).length;
  const stayed = abroad.some(({ source, day }) => observations.some((before) => before.source === source && isFoundAbroad(before) && isFresh(before, today) && daysBetween(before.day, day) >= APART_DAYS));
  if (abroad.length >= 2 && here >= 2) return 'strong';
  return (abroad.length >= 2 || stayed) && here >= 1 ? 'medium' : 'weak';
}
