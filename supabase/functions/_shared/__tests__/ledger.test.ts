import { expect, test } from 'vitest';

import { toMain } from '../ledger.ts';

// The same values as supabase/tests/ledger.test.sql: what the app shows before saving is what the database stores.
test('dollars become whole pesos', () => {
  expect(toMain({ minor: 1_200, currency: 'USD' }, 3472.7)).toBe(41_672);
  expect(toMain({ minor: 1_000, currency: 'USD' }, 3500.5)).toBe(35_005);
});

test('half a peso rounds away from zero, both ways', () => {
  expect(toMain({ minor: 1, currency: 'USD' }, 3450)).toBe(35);
  expect(toMain({ minor: -1, currency: 'USD' }, 3450)).toBe(-35);
  expect(toMain({ minor: 1, currency: 'USD' }, 3449.999999)).toBe(34);
});

test('a large amount keeps every peso', () => {
  // 9,876,543.21 dollars at 3,472.123457 is 34,292,577,353.6 pesos: more digits than a decimal number holds safely.
  expect(toMain({ minor: 987_654_321, currency: 'USD' }, 3472.123457)).toBe(Number((987_654_321n * 3_472_123_457n + 50_000_000n) / 100_000_000n));
});

test('pesos stay as they are', () => {
  expect(toMain({ minor: 95_000, currency: 'COP' }, 3472.7)).toBe(95_000);
});
