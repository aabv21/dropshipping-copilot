import { describe, expect, it } from 'vitest';

import { type Costs, verdict } from '../../decision/verdict.ts';
import { kpis } from '../../kpis.ts';
import type { AdNow } from '../../campaign/compare.ts';
import { health, type Test, testFigures } from '../../outcome.ts';
import { factOf, type Known, whatIf } from '../facts.ts';

const TODAY = '2026-12-23';
const PRINTER: Costs = { price: 89_900, cost: 38_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 75, resells: true };
type Entry = Known['entries'][number];
type Order = Known['orders'][number];

let next = 0;
const entry = (type: Entry['type'], main_minor: number, row: Partial<Entry> = {}): Entry => ({ id: `e${String(next++)}`, type, main_minor, day: '2026-12-20', order_id: null, product_id: null, reverses: null, ...row });
const order = (state: Order['state'], row: Partial<Order> = {}): Order =>
  ({ id: `o${String(next++)}`, state, amount_minor: 89_900, placed_on: '2026-12-10', delivered_on: state === 'delivered' ? '2026-12-14' : null, returned_on: null, product_id: 'p-brush', units: 1, campaign_id: null, ad_number: null, ...row });

const nothing: Known = { today: TODAY, from: '2026-10-01', entries: [], orders: [], late: 0, tested: [], budget: { tests: 3, free: 690_000 }, products: [], names: new Map([['p-brush', 'Cepillo'], ['p-lamp', 'Lámpara']]) };
const known = (some: Partial<Known>): Known => ({ ...nothing, ...some });

/** A product as the radar judges it, with every page looked at. */
function product(id: string, name: string, { costs = PRINTER, isAside = false } = {}): Known['products'][number] {
  const seen = { day: '2026-12-20' };
  return {
    id, name, costs, ownAds: null, isAside,
    verdict: verdict({
      costs, today: TODAY, permit: null, unwanted: false, ownAds: null, learned: 0,
      answers: { video: 'yes', home: 'yes', price: 'yes', big: 'no', parts: 'no', permit: 'no', brand: 'no' },
      observations: [
        { ...seen, source: 'trends_origin', trend: 'up' }, { ...seen, source: 'trends_here', trend: 'up' }, { ...seen, source: 'amazon', rank: 'best' },
        { ...seen, source: 'tiktok', found: true }, { ...seen, source: 'offers_here', offers: 8, low: 79_900, high: 119_900 }, { ...seen, source: 'ads_here', ads: 2 },
      ],
    }),
  };
}

/** A test that began on Sunday, with what was written of its ads. */
function tested(id: string, name: string, spent: readonly number[], { limit = 210_000, stopped = false } = {}): Known['tested'][number] {
  const test: Test = { id: `t-${id}`, product_id: id, loss_limit: limit, daily: 35_000, started_on: '2026-12-20', stopped_on: stopped ? '2026-12-22' : null, own_budget: null, ads_complete_to: null };
  const entries = spent.map((amount, index) => entry('ad_spend', amount, { product_id: id, day: `2026-12-${String(20 + index)}` }));
  const figures = testFigures(test, { entries, orders: [], costs: PRINTER, today: TODAY });
  return { test, name, figures, ads: null, most: 40_000, health: health(test, figures, 40_000), phase: stopped ? 'finished' : 'running' };
}

describe('what was left of the month', () => {
  it('is the one Home shows', () => {
    const entries = [
      entry('sale', 89_900, { day: '2026-12-14' }), entry('product_cost', 30_000), entry('shipping', 14_500), entry('ad_spend', 20_000),
      // Last month's is not of this one.
      entry('ad_spend', 500_000, { day: '2026-11-30' }),
    ];
    const orders = [order('delivered')];
    const { kept, cameIn, wentOut } = kpis({ entries, orders, time: [], period: { from: '2026-12-01', to: '2026-12-31' } });
    expect(factOf('month', known({ entries, orders }))).toEqual({ key: 'month', month: '2026-12', kept, cameIn, wentOut, most: 'product', mostAmount: 30_000, delivered: 1, expenses: 3, uncosted: 0 });
    expect(kept).toBe(25_400);
  });

  it('counts as one expense what was cancelled and written again', () => {
    const wrong = entry('shipping', 1_450);
    const entries = [entry('sale', 89_900), wrong, entry('shipping', -1_450, { reverses: wrong.id }), entry('shipping', 14_500)];
    expect(factOf('month', known({ entries, orders: [order('delivered')] }))).toMatchObject({ expenses: 1, wentOut: 14_500 });
  });

  it('gives no result while no order has ended', () => {
    expect(factOf('month', known({ entries: [entry('ad_spend', 20_000)], orders: [order('shipped')] }))).toMatchObject({ kept: null, wentOut: 20_000 });
  });

  it('with nothing recorded it says so and gives no figure', () => {
    for (const key of ['month', 'sold', 'tests', 'best', 'ads_per_order', 'shipping'] as const) expect(factOf(key, nothing)).toEqual({ key: 'nothing', about: key });
    expect(factOf('budget', known({ budget: null }))).toEqual({ key: 'nothing', about: 'budget' });
  });
});

describe('what was sold', () => {
  it('counts the orders by the day they were placed, without the cancelled ones', () => {
    const orders = [
      order('placed', { placed_on: TODAY, amount_minor: 50_000 }), order('shipped', { placed_on: TODAY, amount_minor: 60_000 }), order('cancelled', { placed_on: TODAY }),
      order('delivered', { placed_on: '2026-12-22', amount_minor: 40_000 }), order('returned', { placed_on: '2026-12-17', amount_minor: 30_000 }),
      // Eight days with today, and another month.
      order('delivered', { placed_on: '2026-12-16', amount_minor: 20_000 }), order('delivered', { placed_on: '2026-11-30', amount_minor: 900_000 }),
    ];
    expect(factOf('sold', known({ orders }))).toEqual({ key: 'sold', times: [
      { when: 'today', orders: 2, amount: 110_000 }, { when: 'yesterday', orders: 1, amount: 40_000 }, { when: 'week', orders: 4, amount: 180_000 }, { when: 'month', orders: 5, amount: 200_000 },
    ] });
  });

  it('on the first of a month, yesterday was of the one before', () => {
    const orders = [order('placed', { placed_on: '2026-11-30', amount_minor: 40_000 })];
    expect(factOf('sold', known({ today: '2026-12-01', orders }))).toMatchObject({ times: [{ orders: 0 }, { orders: 1 }, { orders: 1 }, { when: 'month', orders: 0, amount: 0 }] });
  });

  it('with only cancelled orders nothing was sold yet', () => {
    expect(factOf('sold', known({ orders: [order('cancelled')] }))).toEqual({ key: 'nothing', about: 'sold' });
  });
});

describe('what to do now', () => {
  it('puts the most urgent first', () => {
    const fact = factOf('todo', known({
      late: 2, products: [product('p-lamp', 'Lámpara', { costs: { ...PRINTER, cost: 9_000 } })],
      tested: [tested('p-a', 'Sin anotar', [35_000]), tested('p-b', 'En su límite', [35_000, 100_000, 80_000])],
    }));
    expect(fact).toEqual({ key: 'todo', steps: [
      { do: 'stop', product: 'En su límite', id: 'p-b', why: 'limit', left: 0 },
      { do: 'write_ads', product: 'Sin anotar', id: 'p-a' },
      { do: 'confirm', orders: 2 },
      { do: 'test', product: 'Lámpara', id: 'p-lamp' },
    ] });
  });

  describe('with the ads of a test', () => {
    const ad = (number: number, state: AdNow['state'], spent = 54_000, orders = 1): AdNow => ({ number, angle: 'problem', spent, contacts: 9, orders, each: orders === 0 ? null : spent / orders, state });
    const steps = (spent: number[], ...ads: AdNow[]) => {
      const fact = factOf('todo', known({ budget: { tests: 0, free: 0 }, tested: [{ ...tested('p-a', 'Lámpara', spent), ads }] }));
      return fact.key === 'todo' ? fact.steps : [];
    };
    const off = { do: 'stop_ad', product: 'Lámpara', id: 'p-a', ad: 1, angle: 'problem', spent: 54_000, orders: 1 };

    it('says which one to turn off, and the days to write after it', () => {
      expect(steps([35_000, 35_000, 10_000], ad(1, 'stop'), ad(2, 'best'), ad(3, 'early'))).toEqual([off]);
      expect(steps([35_000], ad(1, 'stop'), ad(2, 'best'))).toEqual([off, { do: 'write_ads', product: 'Lámpara', id: 'p-a' }]);
    });
    it('says which one to turn on again, but not in a test that has to stop', () => {
      const on = { do: 'start_ad', product: 'Lámpara', id: 'p-a', ad: 2, angle: 'problem', spent: 54_000, orders: 5 };
      expect(steps([35_000, 35_000, 10_000], ad(1, 'stop'), ad(2, 'again', 54_000, 5))).toEqual([off, on]);
      expect(steps([110_000, 100_000], ad(1, 'early'), ad(2, 'again', 54_000, 5))).toMatchObject([{ do: 'stop', why: 'limit' }]);
    });
    it('says to stop the test when none of those still on is worth it', () => {
      expect(steps([35_000, 35_000, 10_000], ad(1, 'stop'), ad(2, 'stopped'))).toEqual([{ do: 'stop', product: 'Lámpara', id: 'p-a', why: 'ads', left: 130_000 }]);
    });
    it('says nothing of one while it isn’t known where the orders came from', () => {
      expect(steps([35_000, 35_000, 10_000], ad(1, 'ask'), ad(2, 'early'))).toEqual([]);
    });
    it('and says it once, when the whole test has to stop', () => {
      expect(steps([100_000, 100_000, 10_000], ad(1, 'stop'), ad(2, 'early'))).toMatchObject([{ do: 'stop', why: 'limit' }]);
    });
  });

  it('never proposes a product that was already tested, or put aside', () => {
    const products = [product('p-a', 'Probado', { costs: { ...PRINTER, cost: 9_000 } }), product('p-c', 'Descartado', { costs: { ...PRINTER, cost: 9_000 }, isAside: true })];
    const fact = factOf('todo', known({ products, tested: [tested('p-a', 'Probado', [35_000, 35_000, 35_000], { stopped: true })] }));
    expect(fact).toEqual({ key: 'todo', steps: [{ do: 'check' }] });
  });

  it('asks for nothing that has to be paid when there is no money for another test', () => {
    const products = [product('p-lamp', 'Lámpara', { costs: { ...PRINTER, cost: 9_000 } })];
    expect(factOf('todo', known({ products, budget: { tests: 0, free: 20_000 } }))).toEqual({ key: 'todo', steps: [] });
  });

  it('sends whoever has just arrived to look at a product', () => {
    expect(factOf('todo', nothing)).toEqual({ key: 'todo', steps: [{ do: 'check' }] });
  });
});

describe('the tests', () => {
  const all = known({ tested: [tested('p-a', 'Aspiradora', [35_000, 35_000, 35_000]), tested('p-old', 'Vieja', [9_000], { stopped: true })] });
  const one = { id: 't-p-a', about: 'p-a', product: 'Aspiradora', spent: 105_000, limit: 210_000, left: 105_000, most: 40_000, unwritten: 0 };

  it('are only those that are not over', () => {
    expect(factOf('tests', all)).toEqual({ key: 'tests', tests: [{ ...one, health: 'early' }] });
  });

  it('answer about the one on screen', () => {
    expect(factOf('test_now', all, 'p-a')).toEqual({ key: 'tests', tests: [{ ...one, health: 'early' }] });
    expect(factOf('when_stop', all, 'p-a')).toEqual({ key: 'when_stop', spent: 105_000, limit: 210_000, left: 105_000, most: 40_000, unwritten: 0 });
    expect(factOf('limit_left', all, 'p-a')).toMatchObject({ key: 'limit_left', left: 105_000 });
    expect(factOf('limit_left', all, 'p-other')).toEqual({ key: 'nothing', about: 'limit_left' });
  });
});

describe('the business', () => {
  const orders = [order('delivered'), order('delivered', { product_id: 'p-lamp', delivered_on: '2026-11-14', placed_on: '2026-11-10' }), order('returned', { returned_on: '2026-12-16' }), order('cancelled')];
  const entries = [
    entry('sale', 89_900, { product_id: 'p-brush' }), entry('sale', 60_000, { product_id: 'p-lamp', day: '2026-11-14' }), entry('ad_spend', 45_000, { product_id: 'p-brush' }),
    entry('shipping', 27_000, { product_id: 'p-brush' }), entry('tool', 90_000),
  ];

  it('says which product leaves most, over the last three months', () => {
    expect(factOf('best', known({ orders, entries }))).toEqual({ key: 'best', id: 'p-lamp', product: 'Lámpara', kept: 60_000, delivered: 1, from: '2026-10-01' });
  });

  it('does not call the best to one with no order that ended', () => {
    expect(factOf('best', known({ orders: [order('shipped')], entries: [entry('ad_spend', 1_000, { product_id: 'p-brush' })] }))).toEqual({ key: 'nothing', about: 'best' });
  });

  it('says what each order costs in ads and in shipping, without the cancelled ones', () => {
    expect(factOf('ads_per_order', known({ orders, entries }))).toEqual({ key: 'ads_per_order', amount: 15_000, orders: 3, from: '2026-10-01' });
    expect(factOf('shipping', known({ orders, entries }))).toEqual({ key: 'shipping', amount: 9_000, orders: 3, from: '2026-10-01' });
  });
});

describe('a product', () => {
  const printer = known({ products: [product('p-printer', 'Mini impresora')] });
  const about = 'p-printer';

  it('says what would have to change', () => {
    expect(factOf('change', printer, about)).toEqual({ key: 'change', works: false, maxCost: 20_500, cost: 38_000, minPrice: 126_900, price: 89_900 });
  });

  it('says why, with the account behind it', () => {
    expect(factOf('why', printer, about)).toEqual({ key: 'product', id: about, product: 'Mini impresora', verdict: 'wait', why: 'money', score: 100, beforeAds: 19_475, adsNeeded: 22_475, guessedAds: true });
  });

  it('says what an order may cost, and what weighs most in each sale', () => {
    expect(factOf('most_per_order', printer, about)).toEqual({ key: 'most_per_order', amount: 9_361 });
    expect(factOf('costs_most', printer, about)).toEqual({ key: 'costs_most', part: 'product', amount: 38_000, price: 89_900, guessedAds: true });
  });

  it('with no account yet it asks for it instead of guessing', () => {
    const empty = known({ products: [product(about, 'Sin cuentas', { costs: { ...PRINTER, price: null } })] });
    for (const key of ['change', 'most_per_order', 'costs_most'] as const) expect(factOf(key, empty, about)).toEqual({ key: 'nothing', about: key });
    expect(factOf('why', empty, about)).toMatchObject({ key: 'product', beforeAds: null, adsNeeded: null });
  });

  it('that is not there has no answer', () => {
    for (const key of ['why', 'change', 'most_per_order', 'costs_most'] as const) expect(factOf(key, printer, 'p-other')).toEqual({ key: 'nothing', about: key });
  });
});

describe('what if', () => {
  it('selling it at 70,000 changes the fees too', () => {
    expect(whatIf(PRINTER, { price: 70_000 }, null)).toEqual({ key: 'what_if', price: 70_000, cost: 38_000, beforeAds: 5_147, adsNeeded: 17_500, guessedAds: true, works: false });
  });

  it('uses what they really pay for ads once it is known', () => {
    expect(whatIf(PRINTER, { cost: 9_000 }, 12_000)).toMatchObject({ cost: 9_000, adsNeeded: 12_000, guessedAds: false, works: true });
  });

  it('has no answer while something is missing', () => {
    expect(whatIf({ ...PRINTER, shipping: null }, { price: 70_000 }, null)).toEqual({ key: 'nothing', about: 'change' });
  });
});
