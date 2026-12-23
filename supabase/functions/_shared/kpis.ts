import { type EntryGroup, type EntryType, GROUP } from './ledger.ts';

export type OrderState = 'placed' | 'shipped' | 'delivered' | 'returned' | 'cancelled';

/** The columns each figure needs, named as in the database. Amounts are in the person's main currency. */
export type Entry = { type: EntryType; day: string; main_minor: number };
export type Order = { state: OrderState; amount_minor: number; placed_on: string; delivered_on: string | null; returned_on: string | null };
export type TimeEntry = { day: string; minutes: number };

/** Two days written `YYYY-MM-DD`, both included. */
export type Period = { from: string; to: string };

/** Under this many finished orders, a percentage says more about luck than about the business. */
export const ENOUGH_ORDERS = 20;
export type Rate = number | 'too_few';

const over = (amount: number, count: number): number | null => (count > 0 ? amount / count : null);

/**
 * Every figure of a period, from the entries and orders behind it. Amounts are exact; the divisions are not rounded.
 * Null means there is nothing to divide by yet, which is not the same as zero.
 */
export function kpis({ entries, orders, time, period }: { entries: readonly Entry[]; orders: readonly Order[]; time: readonly TimeEntry[]; period: Period }) {
  const within = (day: string | null) => day !== null && day >= period.from && day <= period.to;

  const totals: Record<EntryGroup, number> = { income: 0, product: 0, shipping: 0, fees: 0, ads: 0, other: 0 };
  let sales = 0;
  for (const { type, day, main_minor } of entries) {
    if (!within(day)) continue;
    totals[GROUP[type]] += main_minor;
    if (type === 'sale') sales += main_minor;
  }
  const { income: cameIn, ...parts } = totals;
  const wentOut = Object.values(parts).reduce((sum, part) => sum + part, 0);
  const kept = cameIn - wentOut;

  // By how it ended: an order that arrived and then came back is a returned one, on the day it came back.
  const arrived = orders.filter((order) => order.state === 'delivered' && within(order.delivered_on));
  const returned = orders.filter((order) => order.state === 'returned' && within(order.returned_on)).length;
  const delivered = arrived.length;
  const finished = delivered + returned;
  const placed = orders.filter((order) => order.state !== 'cancelled' && within(order.placed_on)).length;

  const minutes = time.reduce((sum, entry) => (within(entry.day) ? sum + entry.minutes : sum), 0);
  const waited = arrived.reduce((sum, order) => sum + (Date.parse(order.delivered_on ?? '') - Date.parse(order.placed_on)) / 86_400_000, 0);
  const rate = (count: number): Rate => (finished < ENOUGH_ORDERS ? 'too_few' : count / finished);

  return {
    cameIn, parts, wentOut, kept, sales,
    placed, delivered, returned, finished, minutes,
    margin: over(kept, cameIn),
    /** What each peso of ads brought back. */
    perAd: over(sales, parts.ads),
    adsPerOrder: over(parts.ads, placed),
    /** The most that ads can cost per order before losing money: what a finished order leaves without counting them. */
    breakEvenAds: over(kept + parts.ads, finished),
    averageOrder: over(arrived.reduce((sum, order) => sum + order.amount_minor, 0), delivered),
    daysToDeliver: over(waited, delivered),
    perHour: over(kept * 60, minutes),
    deliveryRate: rate(delivered),
    returnRate: rate(returned),
  };
}

export type Kpis = ReturnType<typeof kpis>;

/** What the orders on their way will bring if they arrive. Never part of the profit. */
export function pendingMoney(orders: readonly Order[]): { orders: number; minor: number } {
  const open = orders.filter(({ state }) => state === 'placed' || state === 'shipped');
  return { orders: open.length, minor: open.reduce((sum, order) => sum + order.amount_minor, 0) };
}
