import { expect, test } from 'vitest';

import { evidence, latest, type Observation } from '../facts.ts';

const TODAY = '2026-12-24';
const day = TODAY;
const rising: Observation = { source: 'trends_origin', day, trend: 'up' };
const onAmazon: Observation = { source: 'amazon', day, rank: 'listed' };
const offers: Observation = { source: 'offers_here', day, offers: 22, low: 79_900, high: 139_900 };
const ads: Observation = { source: 'ads_here', day, ads: 5 };
const level = (...seen: Observation[]) => evidence(seen, TODAY);

test('the last look at each page is the one that counts', () => {
  const seen = latest([{ ...offers, day: '2026-12-20', low: 899_000, high: 999_000 }, offers, { ...ads, day: '2026-12-12' }, { ...ads, day: '2026-12-11', ads: 90 }], TODAY);
  expect(seen).toEqual({ offers_here: offers, ads_here: { ...ads, day: '2026-12-12' } });
});

test('what was seen 14 days ago counts, and a day later it does not', () => {
  expect(latest([{ ...ads, day: '2026-12-10' }], TODAY).ads_here).toBeDefined();
  expect(latest([{ ...ads, day: '2026-12-09' }], TODAY)).toEqual({});
});

test('two pages abroad and two readings here are strong data', () => {
  expect(level(rising, onAmazon, offers, ads)).toBe('strong');
  expect(level(rising, onAmazon, offers)).toBe('medium');
});

test('without looking on both sides there is little data', () => {
  expect(level(rising, onAmazon)).toBe('weak');
  expect(level(offers, ads)).toBe('weak');
  expect(level()).toBe('weak');
});

test('one page abroad is enough if the product is still there a week later', () => {
  expect(level(rising, offers, ads)).toBe('weak');
  expect(level(rising, { ...rising, day: '2026-12-18' }, offers)).toBe('weak');
  expect(level(rising, { ...rising, day: '2026-12-17' }, offers)).toBe('medium');
  expect(level(rising, { ...rising, day: '2026-12-09' }, offers)).toBe('weak');
});

test('not finding it abroad says nothing in its favor, but knowing that nobody sells it here does count', () => {
  expect(level({ source: 'trends_origin', day, trend: 'none' }, { source: 'amazon', day, rank: 'none' }, { source: 'tiktok', day, found: false }, offers, ads)).toBe('weak');
  expect(level(rising, { source: 'tiktok', day, found: true }, { source: 'offers_here', day, offers: 0, low: null, high: null }, { ...ads, ads: 0 })).toBe('strong');
});
