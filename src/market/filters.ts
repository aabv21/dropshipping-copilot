import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { NICHES } from '../../supabase/functions/_shared/niches.ts';
import type { Check } from './useChecks.ts';

/** From this many on, the list is long enough to look for something in it. */
export const ENOUGH_TO_FILTER = 5;
/** In pesos. The one in the middle has both. */
export const PRICES = { low: 50_000, high: 100_000 } as const;

/** What can be chosen of each thing. `none` is a product with no price yet. */
export const CHOICES = { kind: NICHES, price: ['low', 'middle', 'high', 'none'], data: ['strong', 'medium', 'weak'] } as const;
export type Filters = { [K in keyof typeof CHOICES]?: (typeof CHOICES)[K][number] };
const KEYS = ['kind', 'price', 'data'] as const satisfies readonly (keyof Filters)[];

/** They are part of the address, so coming back from a product finds the same list. A word that isn't one of ours filters nothing. */
export const filtersIn = (params: URLSearchParams): Filters => Object.fromEntries(KEYS.flatMap((key) => {
  const asked = CHOICES[key].find((choice) => choice === params.get(key));
  return asked === undefined ? [] : [[key, asked]];
}));

const priceOf = (price: number | null): Filters['price'] => (price === null ? 'none' : price < PRICES.low ? 'low' : price <= PRICES.high ? 'middle' : 'high');
export const passes = ({ kind, price, data }: Filters, check: Check, { evidence }: Verdict): boolean =>
  (kind === undefined || kind === check.niche) && (price === undefined || price === priceOf(check.costs.price)) && (data === undefined || data === evidence);
