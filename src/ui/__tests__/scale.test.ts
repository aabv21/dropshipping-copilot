import { expect, test } from 'vitest';

import { stepOf } from '../scale.ts';

test('a mark is worth a round amount, the largest one that still gives six marks', () => {
  expect(stepOf(1_798_000)).toBe(200_000);
  expect(stepOf(1_200_000)).toBe(200_000);
  expect(stepOf(1_199_999)).toBe(100_000);
  expect(stepOf(89_900)).toBe(10_000);
  expect(stepOf(300)).toBe(50);
  expect(stepOf(10)).toBe(1);
});

test('there are no marks where there is nothing to measure, and never less than a peso', () => {
  expect(stepOf(0)).toBe(0);
  expect(stepOf(3)).toBe(1);
});
