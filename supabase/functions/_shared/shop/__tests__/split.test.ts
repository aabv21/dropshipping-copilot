import { expect, test } from 'vitest';

import { split } from '../split.ts';

const sum = (parts: readonly number[]) => parts.reduce((all, part) => all + part, 0);

test('a total is shared by what each one costs, to the peso', () => {
  expect(split(151_800, [99_900, 39_900])).toEqual([108_475, 43_325]);
  expect(split(100_000, [1, 1, 1])).toEqual([33_333, 33_334, 33_333]);
  expect(split(59_900, [12_345])).toEqual([59_900]);
});

test('with nothing to go by, all get the same', () => {
  expect(split(30_000, [0, 0, 0])).toEqual([10_000, 10_000, 10_000]);
  expect(split(30_000, [])).toEqual([]);
});

test('the parts always add up, and none is negative', () => {
  // The same numbers every time, with no need of a library.
  let seed = 7;
  const next = (most: number) => { seed = (seed * 48_271) % 2_147_483_647; return seed % most; };
  for (let round = 0; round < 1_000; round += 1) {
    const total = next(5) === 0 ? next(12) : next(9_000_000);
    const weights = Array.from({ length: 1 + next(12) }, () => next(3) === 0 ? 1 : next(400_000));
    const parts = split(total, weights);
    expect([sum(parts), parts.every((part) => Number.isInteger(part) && part >= 0), parts.length]).toEqual([total, true, weights.length]);
  }
});
