import { expect, test } from 'vitest';

import type { Locale } from '../locale.ts';
import { formatMoney, formatRate, parseAmount } from '../money.ts';
import type { Currency } from '../money.ts';

test.each([
  ['1.200.000', 'COP', 'es', 1_200_000],
  ['$ 1.200.000', 'COP', 'es', 1_200_000],
  ['$\u00a01.200.000', 'COP', 'es', 1_200_000],
  ['1200000', 'COP', 'es', 1_200_000],
  ['1,200,000', 'COP', 'en', 1_200_000],
  ['$ 1.200.000,00', 'COP', 'es', 1_200_000], // as banks write it
  ['12,50', 'USD', 'es', 1_250],
  ['12,5', 'USD', 'es', 1_250],
  ['US$ 12,50', 'USD', 'es', 1_250],
  ['12.50', 'USD', 'en', 1_250],
  ['1.234,56', 'USD', 'es', 123_456],
  ['0', 'COP', 'es', 0],
  ['1.000.000.000.000', 'COP', 'es', 1_000_000_000_000],
] as const)('parseAmount(%s, %s, %s) is %i', (text, currency, locale, expected) => {
  expect(parseAmount(text, currency, locale)).toBe(expected);
});

test.each<[text: string, currency: Currency, locale: Locale, why: string]>([
  ['1.5', 'COP', 'es', 'a point that groups nothing'],
  ['1.200.00', 'COP', 'es', 'an incomplete group'],
  ['1.200.000,50', 'COP', 'es', 'cents in a currency without them'],
  ['1,200,000', 'COP', 'es', 'the other language'],
  ['0.500', 'COP', 'es', 'a group after a zero'],
  ['12.50', 'USD', 'es', 'the other language'],
  ['12,505', 'USD', 'es', 'three decimals'],
  ['US$ 10', 'COP', 'es', 'another currency'],
  ['-5', 'COP', 'es', 'a negative'],
  ['1e6', 'COP', 'es', 'letters'],
  ['', 'COP', 'es', 'nothing'],
  ['$', 'COP', 'es', 'only the sign'],
  ['1.000.000.000.001', 'COP', 'es', 'more than the database accepts'],
  ['99999999999999999', 'COP', 'es', 'more than a number can hold'],
  ['12,', 'USD', 'es', 'a comma with nothing after it'],
  [',50', 'USD', 'es', 'only cents'],
  ['1,2,3', 'USD', 'es', 'two commas'],
  ['.200', 'COP', 'es', 'a group with nothing before it'],
])('parseAmount refuses %s as %s in %s: %s', (text, currency, locale) => {
  expect(parseAmount(text, currency, locale)).toBeNull();
});

test('formatMoney writes each currency the way each language does', () => {
  const written = (minor: number, currency: 'COP' | 'USD', locale: 'es' | 'en') => formatMoney({ minor, currency }, locale).replace(/\s/g, ' ');
  expect(written(1_200_000, 'COP', 'es')).toBe('$ 1.200.000');
  expect(written(1_250, 'USD', 'es')).toBe('US$ 12,50');
  expect(written(1_250, 'USD', 'en')).toBe('$12.50');
  expect(written(-5_000, 'COP', 'es')).toBe('-$ 5.000');
  // What `-minor` gives when there is nothing.
  expect(written(-0, 'COP', 'es')).toBe('$ 0');
});

test('what formatMoney writes, parseAmount reads back', () => {
  for (const locale of ['es', 'en'] as const) {
    for (const money of [{ minor: 690_000, currency: 'COP' }, { minor: 123_456, currency: 'USD' }, { minor: 5, currency: 'USD' }] as const) {
      expect(parseAmount(formatMoney(money, locale), money.currency, locale)).toBe(money.minor);
    }
  }
});

test('a rate keeps its two decimals', () => {
  expect(formatRate(3_472.7, 'es').replace(/\s/g, ' ')).toBe('$ 3.472,70');
  expect(formatRate(3_472.7, 'en').replace(/\s/g, ' ')).toBe('COP 3,472.70');
});
