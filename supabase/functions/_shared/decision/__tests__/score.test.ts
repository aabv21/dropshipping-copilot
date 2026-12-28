import { expect, test } from 'vitest';

import type { Observation } from '../facts.ts';
import { type Answers, opportunity, PART_MAX } from '../score.ts';

const TODAY = '2026-12-24';
const day = TODAY;
const printer: Observation[] = [
  { source: 'trends_origin', day, trend: 'up' }, { source: 'amazon', day, rank: 'best' }, { source: 'trends_here', day, trend: 'none' },
  { source: 'offers_here', day, offers: 22, low: 79_900, high: 139_900 }, { source: 'ads_here', day, ads: 5 },
];
const answers: Answers = { video: 'yes', home: 'yes', price: 'unknown', big: 'no', parts: 'yes', permit: 'no', brand: 'no' };

test('the points say where they come from, and add up', () => {
  expect(opportunity(printer, answers, TODAY)).toEqual({ total: 72, parts: { demand: 18, momentum: 14, gap: 17, fit: 16, logistics: 7 }, capped: false, learned: 0 });
});

test('the best answers fill each part, and none is worth more than its weight', () => {
  const best: Observation[] = [
    { source: 'trends_origin', day, trend: 'up' }, { source: 'amazon', day, rank: 'best' }, { source: 'tiktok', day, found: true }, { source: 'trends_here', day, trend: 'up' },
    { source: 'offers_here', day, offers: 0, low: null, high: null }, { source: 'ads_here', day, ads: 0 },
  ];
  const { total, parts } = opportunity(best, { video: 'yes', home: 'yes', price: 'yes', big: 'no', parts: 'no' }, TODAY);
  expect(parts).toEqual(PART_MAX);
  expect(total).toBe(100);
});

test('what was not looked at or answered gives nothing', () => {
  expect(opportunity([], {}, TODAY).total).toBe(0);
  expect(opportunity(printer.map((seen) => ({ ...seen, day: '2026-12-01' })), {}, TODAY).total).toBe(0);
});

test('that nobody sells it is only half an opportunity while nobody seems to want it', () => {
  const empty = (trend: 'none' | 'down', ads: number): Observation[] => [{ source: 'trends_here', day, trend }, { source: 'offers_here', day, offers: 2, low: 50_000, high: 60_000 }, { source: 'ads_here', day, ads }];
  expect(opportunity(empty('none', 0), {}, TODAY)).toMatchObject({ parts: { gap: 12 }, capped: true });
  expect(opportunity(empty('down', 0), {}, TODAY)).toMatchObject({ parts: { gap: 25 }, capped: false });
  expect(opportunity(empty('none', 1), {}, TODAY)).toMatchObject({ parts: { gap: 25 }, capped: false });
  // Nobody looked, so nobody can say that nobody wants it.
  expect(opportunity(empty('none', 0).slice(1), {}, TODAY)).toMatchObject({ parts: { gap: 12 }, capped: false });
});

test('the more people sell it and advertise it, the less room there is', () => {
  const gap = (offers: number, ads: number) => opportunity([{ source: 'trends_here', day, trend: 'up' }, { source: 'offers_here', day, offers, low: 1, high: 1 }, { source: 'ads_here', day, ads }], {}, TODAY).parts.gap;
  expect([gap(10, 3), gap(11, 3), gap(30, 10), gap(31, 11), gap(100, 30), gap(300, 31), gap(301, 31)]).toEqual([25, 21, 17, 9, 9, 3, 0]);
});

test('not being sure is worth more than a bad answer and less than a good one', () => {
  const fit = (video: 'yes' | 'unknown' | 'no') => opportunity([], { video }, TODAY).parts.fit;
  const easy = (big: 'yes' | 'unknown' | 'no') => opportunity([], { big }, TODAY).parts.logistics;
  expect([fit('yes'), fit('unknown'), fit('no')]).toEqual([6, 3, 0]);
  expect([easy('no'), easy('unknown'), easy('yes')]).toEqual([7, 3, 0]);
});

test('what was learned from the person is a part of its own, and the total stays between 0 and 100', () => {
  expect(opportunity(printer, answers, TODAY, -10)).toMatchObject({ total: 62, learned: -10 });
  expect(opportunity([], {}, TODAY, -10)).toMatchObject({ total: 0, learned: 0 });
  expect(opportunity(printer, answers, TODAY, 40)).toMatchObject({ total: 100, learned: 28 });
});
