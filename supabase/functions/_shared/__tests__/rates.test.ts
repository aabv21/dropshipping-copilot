import { expect, test } from 'vitest';

import { rateFor } from '../rates.ts';

const rates = [{ day: '2026-12-21', rate: 3445.69 }, { day: '2026-12-20', rate: 3440 }, { day: '2026-12-31', rate: 3500 }];

test('a day with a rate uses its own, whatever the order of the list', () => {
  expect(rateFor('2026-12-20', rates)).toEqual({ day: '2026-12-20', rate: 3440 });
});

test('a day without one uses the latest of the five days before, and says which', () => {
  expect(rateFor('2026-12-26', rates)).toEqual({ day: '2026-12-21', rate: 3445.69 });
});

test('an older rate, a later one or none at all is no rate', () => {
  expect(rateFor('2026-12-27', rates)).toBeNull();
  expect(rateFor('2026-12-19', rates)).toBeNull();
  expect(rateFor('2026-12-20', [])).toBeNull();
});

test('the five days count across a change of year', () => {
  expect(rateFor('2027-01-05', rates)).toEqual({ day: '2026-12-31', rate: 3500 });
  expect(rateFor('2027-01-06', rates)).toBeNull();
});
