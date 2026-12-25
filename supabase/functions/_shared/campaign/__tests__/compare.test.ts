import { describe, expect, test } from 'vitest';

import { stopTestAt } from '../../outcome.ts';
import { type AdResult, adviceOf, compareAds, stopAdAt } from '../compare.ts';

const MOST = 25_936;
const LIMIT = 210_000;
/** Three ads with what each one spent and its orders. */
function compared(ads: readonly (readonly [spent: number | null, orders: number])[], { untold = 0, most = MOST, stopped = [], limit = LIMIT }: { untold?: number; most?: number | null; stopped?: number[]; limit?: number } = {}) {
  const results = ads.map(([spent], index): AdResult => ({ number: index + 1, spent, contacts: 3, stopped: stopped.includes(index + 1) }));
  return compareAds(results, { byAd: new Map(ads.map(([, orders], index) => [index + 1, orders])), untold: Array.from({ length: untold }) }, { most, limit });
}
const states = (...all: Parameters<typeof compared>) => compared(...all).map(({ state }) => state);

test('the example of the approved screens', () => {
  expect(compared([[54_000, 1], [88_000, 6], [29_000, 1]])).toEqual([
    { number: 1, spent: 54_000, contacts: 3, orders: 1, each: 54_000, state: 'stop' },
    { number: 2, spent: 88_000, contacts: 3, orders: 6, each: 88_000 / 6, state: 'best' },
    { number: 3, spent: 29_000, contacts: 3, orders: 1, each: 29_000, state: 'early' },
  ]);
});

describe('when to turn one off', () => {
  test('at what two orders may cost, not a peso before', () => {
    expect(stopAdAt({ most: MOST, limit: LIMIT }, 3)).toBe(51_872);
    expect(states([[51_871, 0], [51_872, 0], [0, 0]])).toEqual(['early', 'stop', 'early']);
  });
  test('never one whose orders cost what they may', () => {
    expect(states([[51_872, 2], [51_873, 2], [0, 0]])).toEqual(['early', 'stop', 'early']);
  });
  test('not while the orders that say no ad could be its own', () => {
    expect(states([[54_000, 1], [0, 0]], { untold: 2 })).toEqual(['ask', 'early']);
    // Even if that one was its own, it would still cost too much.
    expect(states([[54_000, 1], [0, 0]], { untold: 1 })).toEqual(['stop', 'early']);
  });
  test('and not with the first coins of a product that has no room for ads', () => {
    expect(states([[1_000, 0], [0, 0], [17_500, 0]], { most: 0 })).toEqual(['early', 'early', 'stop']);
  });
});

describe('which one is the best', () => {
  test('two orders are never enough, however cheap', () => {
    expect(states([[2_000, 2], [60_000, 3]])).toEqual(['early', 'best']);
  });
  test('the cheapest order wins, and another that pays off is still good', () => {
    expect(states([[60_000, 3], [40_000, 4], [1_000, 0]])).toEqual(['good', 'best', 'early']);
  });
  test('with the same cost, the one with more orders', () => {
    expect(states([[30_000, 3], [60_000, 6]])).toEqual(['good', 'best']);
  });
  test('one that is off is never the best', () => {
    expect(states([[90_000, 3], [60_000, 5]], { stopped: [1] })).toEqual(['stopped', 'best']);
    expect(states([[30_000, 3], [60_000, 5]], { stopped: [1] })).toEqual(['again', 'best']);
  });
});

describe('what is not known', () => {
  test('with no numbers of the product nothing is said of any', () => {
    expect(states([[88_000, 6], [54_000, 0]], { most: null })).toEqual(['unknown', 'unknown']);
  });
  test('nothing written is not the same as zero', () => {
    expect(states([[null, 2], [0, 0]])).toEqual(['unwritten', 'early']);
    expect(compared([[null, 0]])).toMatchObject([{ spent: 0, orders: 0, each: null }]);
  });
});

test('one that is alone gets the tries of the whole test: it is the test', () => {
  expect(stopAdAt({ most: MOST, limit: LIMIT }, 1)).toBe(stopTestAt({ most: MOST, limit: LIMIT }));
  expect(states([[60_000, 0]])).toEqual(['early']);
  expect(states([[77_808, 0]])).toEqual(['stop']);
});

describe('one that was turned off', () => {
  test('and whose orders were written down later is worth turning on again', () => {
    expect(states([[54_000, 5], [20_000, 0], [15_000, 0]], { stopped: [1] })).toEqual(['again', 'early', 'early']);
    expect(states([[54_000, 0], [20_000, 0]], { stopped: [1] })).toEqual(['stopped', 'early']);
    // One that never came out has nothing to say.
    expect(states([[0, 0], [20_000, 0]], { stopped: [1] })).toEqual(['stopped', 'early']);
  });
  test('is not when nobody knows what it spent, or what an order may cost', () => {
    expect(states([[null, 5], [0, 0]], { stopped: [1] })).toEqual(['stopped', 'early']);
    expect(states([[54_000, 5], [0, 0]], { stopped: [1], most: null })).toEqual(['stopped', 'unknown']);
  });
  test('leaves the last one still on with the tries of the whole test', () => {
    expect(states([[100_000, 3], [60_000, 1], [60_000, 1]], { stopped: [1, 2] })).toEqual(['stopped', 'stopped', 'early']);
    expect(states([[100_000, 3], [60_000, 1], [77_808, 1]], { stopped: [1, 2] })).toEqual(['stopped', 'stopped', 'stop']);
  });
});

describe('what to do about them', () => {
  const advice = (...all: Parameters<typeof compared>) => {
    const { stop, ask, again, others, isOver } = adviceOf(compared(...all));
    const numbers = (ads: readonly { number: number }[]) => ads.map(({ number }) => number);
    return { stop: numbers(stop), ask: numbers(ask), again: numbers(again), others, isOver };
  };
  test('to turn off the ones that cost too much, while others are on', () => {
    expect(advice([[54_000, 1], [88_000, 6], [29_000, 1]])).toEqual({ stop: [1], ask: [], again: [], others: 2, isOver: false });
  });
  test('to stop it all when none of those still on is worth it', () => {
    expect(advice([[54_000, 1], [88_000, 2], [60_000, 1]], { stopped: [2] })).toEqual({ stop: [1, 3], ask: [], again: [], others: 0, isOver: true });
    expect(advice([[54_000, 1], [60_000, 1]], { stopped: [1, 2] })).toEqual({ stop: [], ask: [], again: [], others: 0, isOver: false });
  });
  test('but not when one that was turned off is worth it: that one goes on again', () => {
    expect(advice([[54_000, 1], [88_000, 6], [60_000, 1]], { stopped: [2] })).toEqual({ stop: [1, 3], ask: [], again: [2], others: 0, isOver: false });
  });
  test('and to ask first where the orders came from', () => {
    expect(advice([[54_000, 1], [60_000, 0], [0, 0]], { untold: 2 })).toEqual({ stop: [2], ask: [1], again: [], others: 2, isOver: false });
  });
});
