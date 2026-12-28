import { expect, test } from 'vitest';

import type { Observation } from '../facts.ts';
import { type Answers, QUESTIONS } from '../score.ts';
import { type Case, forYou, type Verdict, verdict } from '../verdict.ts';

const TODAY = '2026-12-24';
const day = TODAY;
const seen = (offers: Partial<Extract<Observation, { source: 'offers_here' }>> = {}): Observation[] => [
  { source: 'trends_origin', day, trend: 'up' }, { source: 'amazon', day, rank: 'best' }, { source: 'trends_here', day, trend: 'same' },
  { source: 'offers_here', day, offers: 14, low: 79_900, high: 149_900, ...offers }, { source: 'ads_here', day, ads: 5 },
];
const costs = { price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 70, resells: true };
const good: Case = {
  observations: seen(), answers: { video: 'yes', home: 'yes', price: 'yes', big: 'no', parts: 'yes', permit: 'no', brand: 'no' },
  costs, permit: null, unwanted: false, ownAds: null, learned: 0, today: TODAY,
};
const say = (change: Partial<Case>) => verdict({ ...good, ...change });
/** Each of these is enough for its own verdict. Together, the first one wins. */
const lowScore = { observations: [...seen({ offers: 900 }).slice(1), { source: 'trends_origin', day, trend: 'down' }, { source: 'tiktok', day, found: false }] as Observation[], answers: { ...good.answers, video: 'no', home: 'no', price: 'no', big: 'yes' } } satisfies Partial<Case>;
const noCost = { costs: { ...costs, cost: null } };
const tooDear = { costs: { ...costs, cost: 45_000 } };

test('good market and the money works: test it', () => {
  expect(say({})).toMatchObject({ key: 'test', adRoom: 31_780, evidence: 'strong', score: { total: 79 } });
});

test('what the person never wants is out before anything else', () => {
  expect(say({ unwanted: true })).toMatchObject({ key: 'discard', why: 'unwanted' });
  expect(say({ unwanted: true, observations: [] })).toMatchObject({ key: 'discard', why: 'unwanted' });
});

test('losing money even at the best price seen is out, with little data or a permit to resolve', () => {
  const cheap = { ...costs, price: 39_900, cost: 14_000, fees: 1_600 };
  const loses = { key: 'discard', why: 'loses', lines: { price: 39_900 } };
  expect(say({ costs: cheap, observations: seen({ low: 29_900, high: 39_900 }) })).toMatchObject(loses);
  expect(say({ costs: cheap, observations: seen({ low: 29_900, high: 39_900 }).slice(3), answers: { ...good.answers, permit: 'yes' } })).toMatchObject(loses);
  // The person set a low price, but others sell it for more: it isn't lost yet.
  expect(say({ costs: cheap })).toMatchObject({ key: 'wait', why: 'money' });
});

test('if shipping alone takes more than the best price, no supplier can fix it', () => {
  expect(say({ costs: { ...costs, price: 19_900, cost: null, fees: 800 }, observations: seen({ low: 15_900, high: 19_900 }) })).toMatchObject({ key: 'discard', why: 'loses', lines: { price: 19_900, cost: 0 } });
});

test('with little data, or no local price, it does not answer', () => {
  expect(say({ observations: seen().slice(0, 3) })).toMatchObject({ key: 'missing', why: 'price' });
  expect(say({ observations: seen().slice(3) })).toMatchObject({ key: 'missing', why: 'evidence' });
  expect(say({ ...lowScore, observations: seen().slice(3) })).toMatchObject({ key: 'missing' });
  expect(say({ observations: seen().map((one) => ({ ...one, day: '2026-12-01' })) })).toMatchObject({ key: 'missing', why: 'evidence' });
});

test('a question with no answer is not a bad answer: it is missing data', () => {
  for (const question of QUESTIONS) {
    const answers = Object.fromEntries(Object.entries(good.answers).filter(([name]) => name !== question));
    expect(say({ answers }), question).toMatchObject({ key: 'missing', why: 'answers' });
  }
});

test('a page nobody looked at, or looked at too long ago, is missing data and not a bad score', () => {
  const all = lowScore.observations;
  expect(say({ ...lowScore, observations: all })).toMatchObject({ key: 'wait', why: 'score' });
  for (const { source } of all) {
    const without = all.filter((one) => one.source !== source);
    const old = all.map((one) => (one.source === source ? { ...one, day: '2026-12-01' } : one));
    for (const observations of [without, old]) expect(say({ ...lowScore, observations }), source).toMatchObject({ key: 'missing' });
  }
  // When the score is enough without it, it isn't needed.
  expect(say({})).toMatchObject({ key: 'test' });
});

test('when nobody sells it here, the price the person sets is the one that counts', () => {
  const alone = [...seen({ offers: 0, low: null, high: null }), { source: 'tiktok', day, found: true } as const];
  expect(say({ observations: alone })).toMatchObject({ key: 'test', adRoom: 31_780 });
  expect(say({ observations: alone, ...noCost })).toMatchObject({ key: 'promising', maxCost: 29_500 });
  expect(say({ observations: alone, costs: { ...costs, price: null } })).toMatchObject({ key: 'missing', why: 'price' });
  // Not looking is not the same as nobody selling it.
  expect(say({ observations: alone.filter(({ source }) => source !== 'offers_here') })).toMatchObject({ key: 'missing', why: 'price' });
});

test('a low score waits, before asking for a cost', () => {
  expect(say(lowScore)).toMatchObject({ key: 'wait', why: 'score' });
  expect(say({ ...lowScore, ...noCost })).toMatchObject({ key: 'wait', why: 'score' });
});

test('a permit waits until it is resolved, and not being sure is not a no', () => {
  for (const permit of ['yes', 'unknown'] as const) {
    const answers: Answers = { ...good.answers, permit };
    expect(say({ answers }), permit).toMatchObject({ key: 'wait', why: 'permit' });
    expect(say({ answers, ...noCost })).toMatchObject({ key: 'wait', why: 'permit' });
    expect(say({ answers, permit: 'confirmed' })).toMatchObject({ key: 'test' });
    expect(say({ answers, permit: 'not_needed' })).toMatchObject({ key: 'test' });
  }
});

test('with no cost yet it says up to how much to pay', () => {
  expect(say(noCost)).toMatchObject({ key: 'promising', maxCost: 29_500 });
  expect(say({ costs: { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true } })).toMatchObject({ key: 'promising', maxCost: null });
  // A cost with no shipping is not an account yet.
  expect(say({ costs: { ...costs, shipping: null } })).toMatchObject({ key: 'promising', maxCost: null });
});

test('at a price where not even a free product works, it says which price would', () => {
  expect(say({ costs: { ...costs, price: 39_900, cost: null, fees: 1_600 } })).toMatchObject({ key: 'wait', why: 'money', maxCost: null, minPrice: 55_900 });
});

test('with no cost typed it never says to test it, however close the numbers are', () => {
  for (let price = 20_000; price <= 120_000; price += 100) {
    const priced = { ...costs, price, cost: null, fees: Math.round(price * .04) };
    const { key, ...rest } = say({ costs: priced, observations: seen({ low: price, high: price * 2 }) });
    expect(key, String(price)).not.toBe('test');
    // The price it suggests is always another one.
    if (key === 'wait' && 'minPrice' in rest) expect(rest.minPrice, String(price)).toBeGreaterThan(price);
  }
});

test('when the money does not work it says what would fix it', () => {
  expect(say(tooDear)).toMatchObject({ key: 'wait', why: 'money', maxCost: 29_500, minPrice: 154_900 });
  expect(say({ ...tooDear, ownAds: 10_000 })).toMatchObject({ key: 'test' });
});

test('it marks what to go for this month, up to the tests that fit', () => {
  const market = (key: Verdict['key'], evidence: Verdict['evidence'], total: number) => ({ key, evidence, score: { total } }) as Verdict;
  const products = [
    { id: 'low', verdict: market('test', 'strong', 66) }, { id: 'medium', verdict: market('promising', 'medium', 90) }, { id: 'top', verdict: market('promising', 'strong', 80) },
    { id: 'waits', verdict: market('wait', 'strong', 95) }, { id: 'next', verdict: market('test', 'strong', 70) },
  ];
  expect([...forYou(products, 0)]).toEqual([]);
  expect([...forYou(products, 1)]).toEqual(['top']);
  // With a small budget only strong data counts.
  expect([...forYou(products, 2)]).toEqual(['top', 'next']);
  expect([...forYou(products, 3)]).toEqual(['medium', 'top', 'next']);
});

test('what the app learned from the person counts in the score, and only there', () => {
  const enough = { ...noCost, observations: [...seen(), { source: 'tiktok', day, found: false }], answers: { ...good.answers, home: 'unknown', price: 'no' } } satisfies Partial<Case>;
  expect(say(enough)).toMatchObject({ key: 'promising', score: { total: 68, learned: 0 } });
  expect(say({ ...enough, learned: -10 })).toMatchObject({ key: 'wait', why: 'score', score: { total: 58, learned: -10 } });
  expect(say({ unwanted: true, learned: 15 })).toMatchObject({ key: 'discard', why: 'unwanted' });
});
