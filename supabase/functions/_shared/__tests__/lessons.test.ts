import { expect, test } from 'vitest';

import { againstOf, fits, inForce, learned, type Lesson, proposals, type Result } from '../lessons.ts';

/** A kitchen product that lost for its price. */
const lost = (price: number | null, change: Partial<Result> = {}): Result => ({ test: `t-${String(price)}`, product: `p-${String(price)}`, niche: 'kitchen', price, outcome: 'lost', reason: 'price', finished_on: '2026-12-10', ...change });
const won = (price: number | null, change: Partial<Result> = {}): Result => lost(price, { test: `w-${String(price)}`, product: `won-${String(price)}`, outcome: 'won', reason: null, ...change });
const THREE = [lost(92_900), lost(94_900), lost(119_900)];
const dear: Lesson = { id: 'l-1', kind: 'rule', niche: 'kitchen', price_from: 92_900, points: -10, text: 'Too dear', other_way: '', state: 'active', source: 'results', reason: 'price', created_on: '2026-12-15' };
const lesson = (change: Partial<Lesson>): Lesson => ({ ...dear, id: crypto.randomUUID(), ...change });
const reminder = lesson({ kind: 'reminder', points: 0, source: 'correction' });

test('three lost for the price propose a rule from the lowest of the three', () => {
  expect(proposals(THREE, [])).toEqual([{ niche: 'kitchen', outcome: 'lost', reason: 'price', priceFrom: 92_900, tests: ['t-92900', 't-94900', 't-119900'] }]);
});

test('a win at that price or above, in the same category, proposes none', () => {
  expect(proposals([...THREE, won(92_900)], [])).toEqual([]);
  expect(proposals([...THREE, won(150_000)], [])).toEqual([]);
  expect(proposals([...THREE, won(60_000)], [])).toHaveLength(1);
  expect(proposals([...THREE, won(150_000, { niche: 'pets' })], [])).toHaveLength(1);
});

test('two are not enough, and neither is the same product tested three times', () => {
  expect(proposals(THREE.slice(1), [])).toEqual([]);
  expect(proposals(THREE.map((result) => ({ ...result, product: 'p-1' })), [])).toEqual([]);
});

test('each reason and each category is counted apart, and not knowing why teaches nothing', () => {
  expect(proposals([lost(1), lost(2), lost(3, { reason: 'ad' })], [])).toEqual([]);
  expect(proposals([lost(1), lost(2), lost(3, { niche: 'pets' })], [])).toEqual([]);
  expect(proposals(THREE.map((result) => ({ ...result, reason: 'unsure' as const })), [])).toEqual([]);
  expect(proposals(THREE.map((result) => ({ ...result, reason: null })), [])).toEqual([]);
});

test('a reason that is not the price is about the whole category', () => {
  expect(proposals(THREE.map((result) => ({ ...result, reason: 'delivery' as const })), [])).toMatchObject([{ reason: 'delivery', priceFrom: null }]);
});

test('without its price, a test says nothing about prices', () => {
  expect(proposals([...THREE.slice(1), lost(null)], [])).toEqual([]);
});

test('three wins and no loss propose one in favour', () => {
  const wins = [won(1), won(2), won(3)];
  expect(proposals(wins, [])).toEqual([{ niche: 'kitchen', outcome: 'won', reason: null, priceFrom: null, tests: ['w-1', 'w-2', 'w-3'] }]);
  expect(proposals([...wins, lost(4)], [])).toEqual([]);
});

test('what was already learned from results, or refused, is not proposed again', () => {
  for (const known of [{}, { state: 'paused' }, { state: 'refused' }, { kind: 'reminder', points: 0 }] as const) expect(proposals(THREE, [lesson(known)])).toEqual([]);
  // Said by the person after only one of them: three in a row is news.
  expect(proposals(THREE, [reminder])).toHaveLength(1);
  expect(proposals(THREE, [lesson({ niche: 'pets' }), lesson({ reason: 'ad' })])).toHaveLength(1);
});

test('it is about products of its category, at its price or above', () => {
  expect(fits(dear, { niche: 'kitchen', price: 92_900 })).toBe(true);
  expect(fits(dear, { niche: 'kitchen', price: 92_899 })).toBe(false);
  expect(fits(dear, { niche: 'pets', price: 99_900 })).toBe(false);
  expect(fits(lesson({ niche: null, price_from: null }), { niche: 'pets', price: null })).toBe(true);
});

test('a rule with a later win goes back to a reminder, and to a rule if the win is corrected away', () => {
  expect(inForce(dear, THREE)).toBe('rule');
  expect(inForce(dear, [...THREE, won(99_900, { finished_on: '2026-12-20' })])).toBe('reminder');
  expect(againstOf(dear, [...THREE, won(99_900)])).toMatchObject({ product: 'won-99900' });
  expect(inForce(dear, [...THREE, won(60_000)])).toBe('rule');
  expect(inForce(dear, [...THREE, won(99_900, { niche: 'pets' })])).toBe('rule');
  expect(inForce(lesson({ points: 10, reason: null, price_from: null }), [won(1), lost(2)])).toBe('reminder');
});

test('a rule the person wrote knew of the wins there were before it', () => {
  const said = lesson({ source: 'correction' });
  expect(inForce(said, [won(99_900, { finished_on: '2026-12-14' })])).toBe('rule');
  expect(inForce(said, [won(99_900, { finished_on: '2026-12-15' })])).toBe('reminder');
});

test('paused or refused, it does nothing', () => {
  for (const state of ['paused', 'refused'] as const) {
    expect(inForce(lesson({ state }), [])).toBe('off');
    expect(inForce(lesson({ state, kind: 'reminder', points: 0 }), [])).toBe('off');
  }
});

test('three rules take 15 points, not 30', () => {
  const pan = { niche: 'kitchen', price: 99_900 } as const;
  expect(learned([dear], THREE, pan)).toEqual({ points: -10, used: [dear], reminders: [] });
  expect(learned([dear, lesson({}), lesson({})], THREE, pan).points).toBe(-15);
  expect(learned([lesson({ points: 10 }), lesson({ points: 10 })], [], pan).points).toBe(15);
  expect(learned([dear, lesson({ points: 10 })], [], pan)).toMatchObject({ points: 0, used: [{}, {}] });
});

test('a reminder leaves the score as it was, and so does a rule that something went against', () => {
  const pan = { niche: 'kitchen', price: 99_900 } as const;
  expect(learned([reminder], [], pan)).toEqual({ points: 0, used: [], reminders: [reminder] });
  expect(learned([dear], [won(99_900)], pan)).toEqual({ points: 0, used: [], reminders: [dear] });
});

test('a product without that price is not touched', () => {
  for (const price of [null, 60_000]) expect(learned([dear, reminder], THREE, { niche: 'kitchen', price })).toEqual({ points: 0, used: [], reminders: [] });
});
