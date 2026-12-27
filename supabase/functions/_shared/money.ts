import { type Locale, REGION } from './locale.ts';

export type Currency = 'COP' | 'USD';

/** An amount in whole minor units: pesos, or cents of a dollar. Never a decimal. */
export type Money = { minor: number; currency: Currency };

const DECIMALS: Readonly<Record<Currency, number>> = { COP: 0, USD: 2 };

/** The largest amount the database accepts, which also keeps every sum exact. */
const MAX_MINOR = 1_000_000_000_000;

const SIGN: Readonly<Record<Currency, RegExp>> = { COP: /^(?:COP|\$)/, USD: /^(?:USD|US\$|\$)/ };

/** Digits alone, or in groups of three. "0.500" is refused: nobody groups after a zero. */
function isWhole(text: string, group: string): boolean {
  const [first = '', ...rest] = text.split(group);
  if (rest.length === 0) return /^\d+$/.test(first);
  return /^[1-9]\d{0,2}$/.test(first) && rest.every((part) => /^\d{3}$/.test(part));
}

/** What a person typed or pasted, in minor units; null when it could mean something else. Never rounds. */
export function parseAmount(text: string, currency: Currency, locale: Locale): number | null {
  const [group, decimal] = locale === 'es' ? ['.', ','] : [',', '.'];
  const [whole = '', cents = '00', ...extra] = text.replace(/\s/g, '').replace(SIGN[currency], '').split(decimal);
  if (extra.length > 0 || !isWhole(whole, group) || !/^\d{1,2}$/.test(cents)) return null;

  const units = Number(whole.replaceAll(group, ''));
  const hundredths = Number(cents.padEnd(2, '0'));
  // Banks write whole pesos as "1.200.000,00": fine while the decimals are zero.
  if (DECIMALS[currency] === 0 && hundredths !== 0) return null;
  const minor = DECIMALS[currency] === 0 ? units : units * 100 + hundredths;
  return minor <= MAX_MINOR ? minor : null;
}

export function formatMoney({ minor, currency }: Money, locale: Locale): string {
  const digits = DECIMALS[currency];
  return new Intl.NumberFormat(REGION[locale], {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  // Plus nothing: a zero turned around is a minus zero, and it would be written with its sign.
  }).format(minor / 10 ** digits + 0);
}

/** Pesos per dollar, with the two decimals the official rate has. */
export const formatRate = (rate: number, locale: Locale): string =>
  new Intl.NumberFormat(REGION[locale], { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(rate);
