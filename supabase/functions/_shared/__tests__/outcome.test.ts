import { describe, expect, test } from 'vitest';

import type { Costs } from '../decision/verdict.ts';
import type { EntryType } from '../ledger.ts';
import { adsForTests, finishedOn, health, heldByTests, leastKept, mostPerOrder, ofTest, outcome, pendingEntries, phase, stillToClose, type Test, type TestEntry, testFigures, type TestOrder } from '../outcome.ts';

const VACUUM = 'vacuum';
const TODAY = '2026-12-23';
const costs: Costs = { price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88, resells: true };
const none: Costs = { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true };

const newTest = (fields: Partial<Test> = {}): Test => ({ id: 'test', product_id: VACUUM, loss_limit: 210_000, daily: 35_000, started_on: '2026-12-01', stopped_on: null, own_budget: null, ads_complete_to: null, ...fields });
const entry = (type: EntryType, main_minor: number, day = '2026-12-02', order_id: string | null = null): TestEntry => ({ type, main_minor, day, order_id, product_id: VACUUM });
const order = (state: TestOrder['state'], fields: Partial<TestOrder> = {}): TestOrder => ({
  id: crypto.randomUUID(), product_id: VACUUM, units: 1, state, amount_minor: 119_900, placed_on: '2026-12-02',
  delivered_on: state === 'delivered' ? '2026-12-06' : null, returned_on: state === 'returned' ? '2026-12-08' : null, campaign_id: null, ad_number: null, ...fields,
});
const times = <T>(count: number, make: () => T) => Array.from({ length: count }, make);
const sales = (orders: readonly TestOrder[]) => orders.filter(({ state }) => state === 'delivered').map(({ id, amount_minor }) => entry('sale', amount_minor, '2026-12-06', id));
/** The test, its figures and how it stands, with everything but the ads taken from the numbers of the product. */
function see(fields: Partial<Test>, orders: TestOrder[], entries: TestEntry[], known: Costs = costs, today = TODAY) {
  const it = newTest(fields);
  const figures = testFigures(it, { orders, entries: [...sales(orders), ...entries], costs: known, today });
  return { ...figures, phase: phase(it, figures, today), outcome: outcome(it, figures, today), health: health(it, figures, mostPerOrder(known)) };
}

test('what is of a test: the orders placed in its days with all they cost, whenever it was, and what names no order on those days', () => {
  const it = newTest({ started_on: '2026-12-02', stopped_on: '2026-12-10' });
  const [mine, before] = [order('delivered'), order('delivered', { placed_on: '2026-12-01' })];
  const { isOrder, isEntry } = ofTest(it, [mine, before], [it, newTest({ id: 'next', started_on: '2026-12-10' })]);
  expect([mine, before, order('placed', { placed_on: '2026-12-10' }), order('placed', { product_id: 'other' })].map(isOrder)).toEqual([true, false, false, false]);
  expect([
    entry('sale', 1, '2026-12-30', mine.id), entry('sale', 1, '2026-12-05', before.id), entry('ad_spend', 1, '2026-12-09'), entry('ad_spend', 1, '2026-12-10'), { ...entry('ad_spend', 1), product_id: null },
  ].map(isEntry)).toEqual([true, false, true, false, false]);
});

describe('while it is running', () => {
  /** It began on the 2nd, the day everything is written, and today is the 3rd. */
  const NEXT = '2026-12-03';
  const now = (orders: TestOrder[], entries: TestEntry[], known = costs) => see({ started_on: '2026-12-02' }, orders, entries, known, NEXT);

  test('what an order may cost in ads is what the numbers of the product leave for them', () => {
    expect(mostPerOrder(costs)).toBe(46_021);
    expect(mostPerOrder({ ...costs, cost: null })).toBeNull();
    expect(mostPerOrder({ ...costs, cost: 119_000 })).toBe(0);
  });

  test('it goes well with a few orders at a cost they can pay', () => {
    const seen = now(times(7, () => order('placed')), [entry('ad_spend', 126_000)]);
    expect(seen).toMatchObject({ spent: 126_000, placed: 7, adsPerOrder: 18_000, phase: 'running', health: 'good', outcome: 'pending' });
  });

  test('two orders are too early to say it goes well', () => {
    expect(now(times(2, () => order('placed')), [entry('ad_spend', 40_000)]).health).toBe('early');
    expect(now([], [entry('ad_spend', 100_000)]).health).toBe('early');
    expect(see({ started_on: NEXT }, [], [], costs, NEXT)).toMatchObject({ health: 'early', adsPerOrder: null });
  });

  test('it goes badly when each order costs too much, and enough was spent to know', () => {
    const it = newTest({ started_on: '2026-12-02' });
    const figures = testFigures(it, { orders: times(2, () => order('placed')), entries: [entry('ad_spend', 120_000)], costs, today: NEXT });
    expect(health(it, figures, 12_400)).toBe('bad');
    expect(health(it, figures, 46_021)).toBe('early');
    expect(see({}, [], [entry('ad_spend', 140_000)]).health).toBe('bad');
  });

  test('a product with no room for ads is not called bad with the first coin', () => {
    const it = newTest({ started_on: '2026-12-02' });
    const after = (spent: number) => health(it, testFigures(it, { orders: [], entries: [entry('ad_spend', spent)], costs, today: NEXT }), 0);
    expect([after(10_000), after(52_500)]).toEqual(['early', 'bad']);
  });

  test('reaching the limit goes before anything else', () => {
    expect(see({}, times(12, () => order('placed')), [entry('ad_spend', 210_000)]).health).toBe('limit');
    expect(see({}, [], [entry('ad_spend', 250_000)], none).health).toBe('limit');
  });

  test('without the costs of the product nothing is said', () => {
    expect(now(times(7, () => order('placed')), [entry('ad_spend', 126_000)], none).health).toBe('unknown');
  });

  test('what Meta says that is not in the accounts counts, and it is known how much it is', () => {
    const said = pendingEntries([{ product_id: VACUUM, day: TODAY, main_minor: 110_000 }, { product_id: 'other', day: TODAY, main_minor: 9_000 }, { product_id: null, day: TODAY, main_minor: 9_000 }]);
    const seen = see({ started_on: '2026-12-22' }, [], [entry('ad_spend', 100_000, '2026-12-22'), ...said]);
    expect(seen).toMatchObject({ spent: 210_000, health: 'limit', unwritten: [], pending: new Map([[TODAY, 110_000]]) });
    // Of a month it is spent too, though it is of no product.
    expect(adsForTests(said, []).tests).toBe(128_000);
    // What they wrote with no product may be that same money: the test counts it, and the month doesn't count it twice.
    const same = [entry('ad_spend', 40_000), ...pendingEntries([{ product_id: VACUUM, day: TODAY, main_minor: 40_000 }, { product_id: null, day: TODAY, main_minor: -40_000 }])].map((row, index) => (index === 0 ? { ...row, product_id: null } : row));
    expect(see({ started_on: TODAY }, [], same).spent).toBe(40_000);
    expect(adsForTests(same, []).tests).toBe(40_000);
  });

  test('a day that Meta has not closed yet is not for anyone to write', () => {
    const waits = pendingEntries([{ product_id: VACUUM, day: '2026-12-04', main_minor: 0 }, { product_id: 'other', day: '2026-12-03', main_minor: 0 }]);
    const seen = see({ started_on: '2026-12-02' }, [], [entry('ad_spend', 35_000), ...waits], costs, '2026-12-05');
    expect(seen).toMatchObject({ spent: 35_000, unwritten: ['2026-12-03'] });
  });

  test('with days nobody wrote, it is not said that it goes well', () => {
    const seen = see({ started_on: '2026-12-01' }, times(4, () => order('placed')), [entry('ad_spend', 35_000)], costs, '2026-12-05');
    expect(seen).toMatchObject({ unwritten: ['2026-12-01', '2026-12-03', '2026-12-04'], health: 'unwritten' });
    expect(see({ started_on: '2026-12-01', ads_complete_to: '2026-12-03' }, [], [], costs, '2026-12-05').unwritten).toEqual(['2026-12-04']);
    expect(see({ started_on: '2026-12-01', ads_complete_to: '2026-12-04' }, times(4, () => order('placed')), [entry('ad_spend', 35_000)], costs, '2026-12-05')).toMatchObject({ unwritten: [], health: 'good' });
  });

  test('those days can only make worse one that already goes badly', () => {
    expect(see({}, [], [entry('ad_spend', 140_000)]).health).toBe('bad');
  });

  test('each day has what was spent and the orders that came', () => {
    const { days } = see({}, [order('placed'), order('placed'), order('placed', { placed_on: '2026-12-03' })], [entry('ad_spend', 35_000), entry('ad_spend', 5_000), entry('ad_spend', 30_000, '2026-12-03')]);
    expect([...days]).toEqual([['2026-12-02', { spent: 40_000, orders: 2 }], ['2026-12-03', { spent: 30_000, orders: 1 }]]);
  });
});

describe('what belongs to a test', () => {
  const stopped = { stopped_on: '2026-12-10' };

  test('an order placed before or after it does not, nor what it cost', () => {
    const before = order('delivered', { placed_on: '2026-11-30' });
    const after = order('delivered', { placed_on: '2026-12-11' });
    const seen = see(stopped, [before, after], [entry('product_cost', 27_000, '2026-12-05', before.id), entry('ad_spend', 9_000, '2026-11-30'), entry('ad_spend', 8_000, '2026-12-11')]);
    expect(seen).toMatchObject({ spent: 0, placed: 0, cameIn: 0, kept: 0 });
  });

  test('a cost of one of its orders does, on whatever day it was paid', () => {
    const mine = order('delivered');
    expect(see(stopped, [mine], [entry('product_cost', 30_000, '2026-12-20', mine.id)]).parts.product).toBe(30_000);
  });

  test('another product never does', () => {
    const others = { ...order('delivered'), product_id: 'lamp' };
    expect(see({}, [others], [{ ...entry('ad_spend', 5_000), product_id: 'lamp' }, { ...entry('tool', 5_000), product_id: null }])).toMatchObject({ spent: 0, placed: 0, kept: 0 });
  });

  test('a cancelled order counts for nothing, but what it cost does', () => {
    const gone = order('cancelled');
    expect(see({}, [gone], [entry('shipping', 14_600, '2026-12-03', gone.id)])).toMatchObject({ placed: 0, kept: -14_600, parts: { product: 0, shipping: 14_600 } });
  });

  test('what was cancelled in the accounts takes itself away', () => {
    expect(see({}, [], [entry('ad_spend', 35_000), entry('ad_spend', -35_000)]).spent).toBe(0);
  });

  test('the day another test of the same product began is of that one', () => {
    const both = [entry('ad_spend', 10_000, '2026-12-09'), entry('ad_spend', 20_000, '2026-12-10')];
    const first = newTest({ stopped_on: '2026-12-10' });
    const second = newTest({ id: 'second', started_on: '2026-12-10' });
    const spent = (it: Test) => testFigures(it, { orders: [], entries: both, costs, today: TODAY, tests: [first, second] });
    expect([spent(first).spent, spent(second).spent]).toEqual([10_000, 20_000]);
    expect(spent(first).unwritten).not.toContain('2026-12-10');
  });
});

describe('the costs nobody wrote down', () => {
  const orders = [...times(10, () => order('delivered')), order('returned'), order('shipped')];

  test('are taken from the numbers of the product, and named', () => {
    const seen = see({ stopped_on: '2026-12-07' }, orders, [entry('ad_spend', 210_000)]);
    expect(seen).toMatchObject({ supposed: ['product', 'shipping', 'fees'], missing: [], cameIn: 1_199_000 });
    // 10 sold, 12 sent and 1 that came back: a returned product is sold again.
    expect(seen.parts).toEqual({ product: 270_000, shipping: 12 * 14_600 + 9_000, fees: 48_000, ads: 210_000, other: 0 });
    expect(seen.kept).toBe(1_199_000 - 270_000 - 184_200 - 48_000 - 210_000);
  });

  test('include the product of a returned order that can not be sold again', () => {
    expect(see({}, [order('returned', { units: 2 })], [], { ...costs, resells: false }).parts.product).toBe(54_000);
  });

  test('are taken only for the orders that lack them', () => {
    const [first, second] = [order('delivered'), order('delivered')];
    expect(see({}, [first, second], [entry('product_cost', 30_000, '2026-12-02', first.id)]).parts.product).toBe(57_000);
  });

  test('are not added to one payment for all of them', () => {
    const seen = see({}, orders, [entry('product_cost', 250_000), entry('shipping', 160_000), entry('platform_fee', 40_000)]);
    expect(seen.parts).toMatchObject({ product: 250_000, shipping: 160_000 + 9_000, fees: 40_000 });
    expect(seen.supposed).toEqual(['shipping']);
    // A tenth less is a discount. The fees are a sixth less.
    expect([...seen.short]).toEqual([['fees', 8_000]]);
  });

  test('one payment that is much less than the numbers say is told, with how much is missing', () => {
    const seen = see({ stopped_on: '2026-12-07' }, orders, [entry('ad_spend', 210_000), entry('product_cost', 189_000)]);
    expect([...seen.short]).toEqual([['product', 81_000]]);
    // What was written stays as it is: it may have been cheaper.
    expect(seen).toMatchObject({ parts: { product: 189_000 }, outcome: 'won' });
    expect(leastKept(seen)).toBe(seen.kept - 81_000);
  });

  test('money given back is not the shipping of an order', () => {
    const back = order('returned');
    expect(see({}, [back], [entry('refund', 119_900, '2026-12-08', back.id), entry('sale', 119_900, '2026-12-06', back.id)])).toMatchObject({ kept: -14_600 - 9_000, supposed: ['shipping'] });
  });

  test('are not covered by one small payment, like a sample', () => {
    const twelve = times(12, () => order('delivered'));
    const dear = { ...costs, cost: 60_000 };
    const without = see({ stopped_on: '2026-12-07' }, twelve, [entry('ad_spend', 500_000)], dear);
    const sample = see({ stopped_on: '2026-12-07' }, twelve, [entry('ad_spend', 500_000), entry('product_cost', 60_000)], dear);
    expect(without).toMatchObject({ outcome: 'lost', supposed: ['product', 'shipping', 'fees'] });
    expect(sample).toMatchObject({ outcome: 'lost', supposed: ['product', 'shipping', 'fees'], kept: without.kept });
    expect(sample.parts.product).toBe(12 * 60_000);
  });

  test('nor by one of a product with no numbers: nobody knows how much it leaves out', () => {
    const twelve = times(12, () => order('delivered'));
    const seen = see({ stopped_on: '2026-12-07' }, twelve, [entry('ad_spend', 200_000), entry('product_cost', 1_000), entry('shipping', 1_000), entry('platform_fee', 1_000)], none);
    expect(seen).toMatchObject({ missing: ['product', 'shipping', 'fees'], outcome: 'inconclusive' });
  });

  test('are said to be missing when the product has no numbers either', () => {
    const seen = see({ stopped_on: '2026-12-07' }, orders, [entry('ad_spend', 110_000)], none);
    expect(seen).toMatchObject({ missing: ['product', 'shipping', 'fees'], supposed: [], outcome: 'inconclusive' });
  });

  test('do not matter for an order that has not left yet', () => {
    expect(see({}, [order('placed')], [], none)).toMatchObject({ missing: [], supposed: [], kept: 0 });
  });
});

describe('after stopping', () => {
  const stopped = { stopped_on: '2026-12-10' };

  test('it waits until nine of every ten orders have arrived or come back', () => {
    const road = [...times(7, () => order('delivered')), order('returned'), ...times(4, () => order('shipped'))];
    const seen = see(stopped, road, [entry('ad_spend', 210_000)]);
    expect(seen).toMatchObject({ arrived: 7, back: 1, onRoad: 4, phase: 'waiting', outcome: 'pending' });
    expect(stillToClose(seen)).toBe(3);
    expect(stillToClose({ placed: 11, arrived: 8, back: 1 })).toBe(1);
    expect(stillToClose({ placed: 10, arrived: 9, back: 0 })).toBe(0);
  });

  test('thirty days are enough waiting', () => {
    const road = times(4, () => order('shipped'));
    expect(see(stopped, road, [entry('ad_spend', 210_000)], costs, '2027-01-08').phase).toBe('waiting');
    expect(see(stopped, road, [entry('ad_spend', 210_000)], costs, '2027-01-09')).toMatchObject({ phase: 'finished', outcome: 'lost' });
  });

  test('it won if it kept money with ten deliveries', () => {
    const orders = [...times(10, () => order('delivered')), order('returned'), order('shipped')];
    expect(see(stopped, orders, [entry('ad_spend', 210_000)])).toMatchObject({ kept: 486_800, phase: 'finished', outcome: 'won' });
    expect(see(stopped, orders.slice(1), [entry('ad_spend', 210_000)]).outcome).toBe('inconclusive');
  });

  test('without the ads it does not win: with the planned ones it may have lost', () => {
    const orders = times(12, () => order('delivered'));
    expect(see(stopped, orders, [])).toMatchObject({ spent: 0, outcome: 'inconclusive' });
    // It kept 612.000 with one day written, and the nine that are missing would be 630.000.
    const dear = see({ ...stopped, daily: 70_000, loss_limit: 700_000 }, orders, [entry('ad_spend', 270_000)]);
    expect(dear).toMatchObject({ kept: 612_000, outcome: 'inconclusive' });
    expect(dear.unwritten).toHaveLength(9);
    // Forgetting one day changes nothing.
    expect(see(stopped, orders, times(9, (() => { let day = 0; return () => entry('ad_spend', 20_000, `2026-12-0${String(day += 1)}`); })())).outcome).toBe('won');
  });

  test('it does not win if what seems to be missing would have taken it all', () => {
    const orders = times(10, () => order('delivered'));
    const dear = { ...costs, cost: 80_000 };
    // It kept 21.000, and four of the ten were never paid for.
    const seen = see(stopped, orders, [entry('ad_spend', 504_000), entry('product_cost', 480_000)], dear);
    expect(seen).toMatchObject({ kept: 21_000, outcome: 'inconclusive' });
    expect(leastKept(seen)).toBe(-299_000);
  });

  test('it can win with no ads, once the person says that nothing is missing', () => {
    expect(see({ ...stopped, ads_complete_to: '2026-12-10' }, times(12, () => order('delivered')), [])).toMatchObject({ unwritten: [], outcome: 'won' });
  });

  test('it lost if money went with at least half the limit spent', () => {
    const orders = [...times(2, () => order('delivered')), order('returned')];
    expect(see(stopped, orders, [entry('ad_spend', 160_000)]).outcome).toBe('lost');
    expect(see(stopped, [], [entry('ad_spend', 105_000)]).outcome).toBe('lost');
    expect(see(stopped, [], [entry('ad_spend', 104_999)]).outcome).toBe('inconclusive');
  });

  test('missing costs can not save one that lost without them', () => {
    expect(see(stopped, [order('delivered')], [entry('ad_spend', 210_000)], none)).toMatchObject({ missing: ['product', 'shipping', 'fees'], outcome: 'lost' });
  });

  test('with nothing sold and nothing spent there is nothing to know', () => {
    expect(see(stopped, [], [])).toMatchObject({ phase: 'finished', outcome: 'inconclusive' });
  });
});

describe('the money for tests', () => {
  const spend = (main_minor: number, day: string, product_id: string | null = VACUUM): TestEntry => ({ type: 'ad_spend', main_minor, day, order_id: null, product_id });

  test('a running test holds what it may still spend', () => {
    const at = (test: Test, spent: number) => ({ test, figures: { spent } });
    expect(heldByTests([at(newTest(), 126_000), at(newTest({ loss_limit: 100_000 }), 130_000), at(newTest({ stopped_on: '2026-12-10' }), 50_000)])).toBe(84_000);
  });

  test('what a winner spends with its own money is not for tests', () => {
    const won = newTest({ stopped_on: '2026-12-10', own_budget: 498_000 });
    const entries = [spend(210_000, '2026-12-10'), spend(90_000, '2026-12-11'), spend(5_000, '2026-12-12', 'lamp'), spend(7_000, '2026-12-12', null), entry('product_cost', 27_000, '2026-12-12')];
    expect(adsForTests(entries, [won])).toEqual({ tests: 222_000, grown: new Map([[VACUUM, 90_000]]) });
    expect(adsForTests(entries, [{ ...won, own_budget: null }])).toEqual({ tests: 312_000, grown: new Map() });
  });

  test('a later test of the same product uses the money for tests again', () => {
    const won = newTest({ stopped_on: '2026-12-10', own_budget: 498_000 });
    const again = newTest({ id: 'again', started_on: '2026-12-15', stopped_on: '2026-12-18' });
    const entries = [spend(1_000, '2026-12-12'), spend(2_000, '2026-12-15'), spend(4_000, '2026-12-20')];
    expect(adsForTests(entries, [again, won])).toEqual({ tests: 6_000, grown: new Map([[VACUUM, 1_000]]) });
  });
});

test('a result is known when its last order closed, or when waiting for them ended', () => {
  const it = newTest({ stopped_on: '2026-12-04' });
  const known = (orders: TestOrder[]) => finishedOn(it, testFigures(it, { orders, entries: [], costs, today: TODAY }));
  expect(known([])).toBe('2026-12-04');
  expect(known([order('delivered', { delivered_on: '2026-12-03' })])).toBe('2026-12-04');
  expect(known([order('delivered'), order('returned')])).toBe('2026-12-08');
  expect(known([order('delivered'), order('shipped')])).toBe('2027-01-03');
});

describe('which ad each order came from', () => {
  const from = (ad_number: number, fields: Partial<TestOrder> = {}) => order('placed', { campaign_id: 'test', ad_number, ...fields });
  const orders = [
    from(1), from(2), from(2, { state: 'returned', returned_on: '2026-12-08' }), order('placed', { id: 'untold' }),
    // It has the ad of another test, so of this one it says nothing.
    from(1, { id: 'other', campaign_id: 'before' }),
    // Cancelled, or from before the test: it isn't one of its orders.
    from(3, { state: 'cancelled' }), order('cancelled'), from(3, { placed_on: '2026-11-30' }),
  ];
  test('each order of the test counts for the ad it says', () => {
    const { byAd, untold, placed } = see({}, orders, []);
    expect([...byAd]).toEqual([[1, 1], [2, 2]]);
    expect(untold).toEqual(['untold', 'other']);
    expect(placed).toBe(5);
  });
});
