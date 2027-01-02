import { describe, expect, test } from 'vitest';

import { type Entry, kpis, type Order, pendingMoney } from '../kpis.ts';
import { ENTRY_TYPES, type EntryType } from '../ledger.ts';

const december = { from: '2026-12-01', to: '2026-12-31' };

const entry = (type: EntryType, main_minor: number, day = '2026-12-10', order_id: string | null = null): Entry => ({ type, main_minor, day, order_id });
const order = (state: Order['state'], fields: Partial<Order> = {}): Order => ({
  id: crypto.randomUUID(),
  state,
  amount_minor: 89_900,
  placed_on: '2026-12-02',
  delivered_on: state === 'delivered' ? '2026-12-06' : null,
  returned_on: state === 'returned' ? '2026-12-08' : null,
  ...fields,
});
const times = <T>(count: number, make: () => T) => Array.from({ length: count }, make);

const orders = [...times(20, () => order('delivered')), ...times(7, () => order('returned')), ...times(6, () => order('shipped'))];
const entries = [
  ...times(20, () => entry('sale', 89_900)),
  entry('product_cost', 560_000),
  entry('shipping', 324_000), entry('return_shipping', 63_000),
  entry('payment_fee', 50_000), entry('platform_fee', 22_000),
  entry('ad_spend', 466_000),
];
const full = kpis({ entries, orders, time: [{ day: '2026-12-10', minutes: 840 }], period: december });

describe('a month with everything', () => {
  test('what came in, where it went and what was left', () => {
    expect(full).toMatchObject({
      cameIn: 1_798_000, sales: 1_798_000, wentOut: 1_485_000, kept: 313_000,
      parts: { product: 560_000, shipping: 387_000, fees: 72_000, ads: 466_000, other: 0 },
    });
  });

  test('of every peso that came in, how much was left', () => {
    expect(full.margin).toBeCloseTo(0.174, 3);
  });

  test('ads per order, against the most they can cost before losing money', () => {
    expect(full.placed).toBe(33);
    expect(full.finished).toBe(27);
    expect(Math.round(full.adsPerOrder ?? 0)).toBe(14_121);
    expect(Math.round(full.breakEvenAds ?? 0)).toBe(28_852);
    expect(full.perAd).toBeCloseTo(3.858, 3);
  });

  test('how many arrive, how long they take and what an hour leaves', () => {
    expect(full).toMatchObject({ delivered: 20, returned: 7, averageOrder: 89_900, daysToDeliver: 4, minutes: 840 });
    expect(full.deliveryRate).toBeCloseTo(0.741, 3);
    expect(full.returnRate).toBeCloseTo(0.259, 3);
    expect(Math.round(full.perHour ?? 0)).toBe(22_357);
  });

  test('an order that arrived and has no cost of its product is counted: what was left is less than it says', () => {
    const arrived = [order('delivered', { id: 'a' }), order('delivered', { id: 'b' }), order('delivered', { id: 'c', delivered_on: '2026-11-30' }), order('returned', { id: 'd' })];
    const of = (...written: Entry[]) => kpis({ entries: [entry('sale', 89_900), ...written], orders: arrived, time: [], period: december }).uncosted;
    expect(of()).toBe(2);
    expect(of(entry('product_cost', 27_000, '2026-12-10', 'a'), entry('shipping', 15_000, '2026-12-10', 'b'))).toBe(1);
    // Paid the month before, it is paid. Written and then cancelled, it isn't.
    expect(of(entry('product_cost', 27_000, '2026-11-28', 'a'), entry('product_cost', 27_000, '2026-12-10', 'b'), entry('product_cost', -27_000, '2026-12-11', 'b'))).toBe(1);
    // One payment for several orders says nothing of which ones.
    expect(of(entry('product_cost', 54_000))).toBe(0);
    expect(full.uncosted).toBe(0);
  });

  test('money on its way is counted apart', () => {
    expect(pendingMoney(orders)).toEqual({ orders: 6, minor: 539_400 });
    expect(pendingMoney([order('placed', { amount_minor: 10_000 }), order('cancelled')])).toEqual({ orders: 1, minor: 10_000 });
  });
});

describe('when there is little to say', () => {
  test('with nothing, every figure that divides is missing, not zero', () => {
    expect(kpis({ entries: [], orders: [], time: [], period: december })).toMatchObject({
      cameIn: 0, wentOut: 0, kept: 0, margin: null, perAd: null, adsPerOrder: null, breakEvenAds: null, averageOrder: null,
      daysToDeliver: null, perHour: null, deliveryRate: 'too_few', returnRate: 'too_few',
    });
  });

  test('costs with no income are a loss, with no margin to speak of', () => {
    const first = kpis({ entries: [entry('ad_spend', 124_000)], orders: times(3, () => order('shipped')), time: [], period: december });
    expect(first).toMatchObject({ kept: -124_000, margin: null, breakEvenAds: null, perAd: 0 });
    expect(Math.round(first.adsPerOrder ?? 0)).toBe(41_333);
  });

  test('a rate needs 20 finished orders', () => {
    const rate = (count: number) => kpis({ entries: [], orders: times(count, () => order('delivered')), time: [], period: december }).deliveryRate;
    expect(rate(19)).toBe('too_few');
    expect(rate(20)).toBe(1);
  });

  test('ads that cost more than an order leaves show a negative limit, not a missing one', () => {
    const bad = kpis({ entries: times(20, () => [entry('sale', 50_000), entry('product_cost', 60_000)]).flat(), orders: times(20, () => order('delivered')), time: [], period: december });
    expect(bad.breakEvenAds).toBe(-10_000);
  });
});

describe('the most that ads can cost per order', () => {
  const sold = times(20, () => entry('sale', 89_900));
  const arrived = times(20, () => order('delivered'));
  const limit = (more: Entry[], others: Order[] = []) => kpis({ entries: [...sold, ...more], orders: [...arrived, ...others], time: [], period: december }).breakEvenAds;

  test('money that no order brought does not raise it', () => {
    expect(limit([])).toBe(89_900);
    expect(limit([entry('other_income', 200_000)])).toBe(89_900);
  });

  test('what an order still on its way has cost does not lower it', () => {
    const open = times(8, () => order('shipped'));
    expect(limit([entry('product_cost', 20_000, '2026-12-10', arrived[0]?.id), ...open.map(({ id }) => entry('product_cost', 42_500, '2026-12-10', id))], open)).toBe(88_900);
  });

  test('a cancelled order did cost what it cost', () => {
    const cancelled = order('cancelled');
    expect(limit([entry('product_cost', 20_000, '2026-12-10', cancelled.id)], [cancelled])).toBe(88_900);
  });

  test('it waits for 20 finished orders, and for most of the period to have finished', () => {
    const after = (finished: number, open: number) => kpis({
      entries: times(finished, () => entry('sale', 89_900)), orders: [...times(finished, () => order('delivered')), ...times(open, () => order('shipped'))], time: [], period: december,
    }).breakEvenAds;
    expect(after(19, 0)).toBeNull();
    expect(after(20, 10)).toBe(89_900);
    expect(after(20, 11)).toBeNull();
  });
});

describe('what belongs to the period', () => {
  test('both ends count, and the days around them do not', () => {
    const days = ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01'];
    const edge = kpis({
      entries: days.map((day) => entry('tool', 1, day)),
      orders: days.map((day) => order('delivered', { placed_on: '2026-11-15', delivered_on: day })),
      time: days.map((day) => ({ day, minutes: 1 })),
      period: december,
    });
    expect(edge).toMatchObject({ wentOut: 2, delivered: 2, minutes: 2, placed: 0 });
  });

  test('an order that arrived and came back counts once, as returned, when it came back', () => {
    const back = order('returned', { delivered_on: '2026-11-28', returned_on: '2026-12-03', placed_on: '2026-11-20' });
    expect(kpis({ entries: [], orders: [back], time: [], period: december })).toMatchObject({ delivered: 0, returned: 1, finished: 1, daysToDeliver: null });
  });

  test('a cancelled order is not one that failed to arrive, nor one that ads paid for', () => {
    const none = kpis({ entries: [entry('ad_spend', 1_000)], orders: [order('cancelled')], time: [], period: december });
    expect(none).toMatchObject({ placed: 0, finished: 0, adsPerOrder: null });
  });

  test('a correction leaves only the right amount', () => {
    const corrected = [entry('tool', 95_000), entry('tool', -95_000), entry('tool', 59_000)];
    expect(kpis({ entries: corrected, orders: [], time: [], period: december })).toMatchObject({ wentOut: 59_000, parts: { other: 59_000 } });
  });

  test('a refund goes out with the returns, and the sale stays', () => {
    const refunded = kpis({ entries: [entry('sale', 89_900), entry('refund', 89_900)], orders: [], time: [], period: december });
    expect(refunded).toMatchObject({ cameIn: 89_900, kept: 0, parts: { shipping: 89_900 } });
  });
});

test('whatever the entries, what came in less what went out is what was left, and the parts add up', () => {
  let seed = 7;
  const next = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
  const random = times(500, () => entry(ENTRY_TYPES[next(ENTRY_TYPES.length)] ?? 'other', next(1_000_000) + 1));
  const all = kpis({ entries: random, orders: [], time: [], period: december });
  expect(all.cameIn - all.wentOut).toBe(all.kept);
  expect(Object.values(all.parts).reduce((sum, part) => sum + part, 0)).toBe(all.wentOut);
  expect(all.cameIn + all.wentOut).toBe(random.reduce((sum, { main_minor }) => sum + main_minor, 0));
});
