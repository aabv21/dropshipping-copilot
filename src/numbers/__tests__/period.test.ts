import { expect, test } from 'vitest';

import { daysOf, moveDay } from '../../i18n/dates.ts';
import { aroundMonth, stretchBefore, weeksUpTo } from '../period.ts';

test('the last eight weeks go from Monday to Sunday, and the last one has the day asked for', () => {
  const weeks = weeksUpTo('2026-12-23');
  expect(weeks.map(({ from }) => from)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  expect(weeks.at(-1)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
  expect(weeksUpTo('2026-12-27').at(-1)?.from).toBe('2026-12-21');
  expect(weeksUpTo('2026-12-28').at(-1)?.from).toBe('2026-12-28');
});

test('a month under way is compared with the same days of the one before, and a finished one with all of it', () => {
  expect(stretchBefore('2026-12', '2026-12-23')).toEqual({ from: '2026-11-01', to: '2026-11-23' });
  expect(stretchBefore('2026-11', '2026-12-23')).toEqual({ from: '2026-10-01', to: '2026-10-31' });
  expect(stretchBefore('2027-03', '2027-03-31')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
});

test('what is read for a month has everything its screens need on any of its days, so yesterday’s copy is good with no connection', () => {
  for (const month of ['2026-12', '2027-01', '2027-02', '2027-03']) {
    const read = aroundMonth(month);
    for (let day = `${month}-01`; day <= daysOf(month).to; day = moveDay(day, 1)) {
      const needed = [daysOf(month), stretchBefore(month, day), ...weeksUpTo(day)];
      expect(needed.filter(({ from, to }) => from < read.from || to > read.to), day).toEqual([]);
    }
  }
});
