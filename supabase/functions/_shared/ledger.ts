import type { Money } from './money.ts';

export type EntryGroup = 'income' | 'product' | 'shipping' | 'fees' | 'ads' | 'other';

/** Every type of entry the database accepts, and the part of the total it belongs to. */
export const GROUP = {
  sale: 'income',
  other_income: 'income',
  product_cost: 'product',
  shipping: 'shipping',
  return_shipping: 'shipping',
  import_cost: 'shipping',
  refund: 'shipping',
  ad_spend: 'ads',
  payment_fee: 'fees',
  platform_fee: 'fees',
  tax: 'other',
  tool: 'other',
  other: 'other',
} as const satisfies Record<string, EntryGroup>;

export type EntryType = keyof typeof GROUP;
export const ENTRY_TYPES = Object.keys(GROUP) as readonly EntryType[];

const RATE_DECIMALS = 1_000_000;

/** An amount in pesos at `rate` pesos per dollar, a half rounding away from zero. The database does the same when it saves; this shows it before. */
export function toMain({ minor, currency }: Money, rate: number): number {
  if (currency === 'COP') return minor;
  // Whole numbers all the way: a decimal would lose pesos in large amounts, or fall on the wrong side of a half.
  const divisor = 100n * BigInt(RATE_DECIMALS);
  const exact = BigInt(Math.abs(minor)) * BigInt(Math.round(rate * RATE_DECIMALS));
  return Math.sign(minor) * Number((exact + divisor / 2n) / divisor);
}
