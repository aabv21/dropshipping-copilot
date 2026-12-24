import { expect, test } from 'vitest';

import { dayName, daysOf, moveDay, moveMonth, weekdayName } from '../dates.ts';

test('a month ends on its last day, also in February and in December', () => {
  expect(daysOf('2026-12')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  expect(daysOf('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
  expect(daysOf('2028-02').to).toBe('2028-02-29');
});

test('months and days move across a year', () => {
  expect(moveMonth('2026-12', 1)).toBe('2027-01');
  expect(moveMonth('2026-01', -1)).toBe('2025-12');
  expect(moveDay('2027-01-01', -1)).toBe('2026-12-31');
});

test('a day keeps its name wherever the device is', () => {
  expect(dayName('2026-12-01', 'es')).toBe('1 de diciembre');
  expect(weekdayName('2026-12-01', 'en')).toBe('Tuesday, December 1');
});
