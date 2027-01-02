import { type EntryGroup, type EntryType, GROUP } from './ledger.ts';

export type OrderState = 'placed' | 'shipped' | 'delivered' | 'returned' | 'cancelled';

/** The columns each figure needs, named as in the database. Amounts are in the person's main currency. */
export type Entry = { type: EntryType; day: string; main_minor: number; order_id: string | null };
export type Order = { id: string; state: OrderState; amount_minor: number; placed_on: string; delivered_on: string | null; returned_on: string | null };
export type TimeEntry = { day: string; minutes: number };

/** Two days written `YYYY-MM-DD`, both included. */
export type Period = { from: string; to: string };

/** Under this many finished orders, a percentage says more about luck than about the business. */
export const ENOUGH_ORDERS = 20;
export type Rate = number | 'too_few';

const isOpen = ({ state }: Order) => state === 'placed' || state === 'shipped';

const over = (amount: number, count: number): number | null => (count > 0 ? amount / count : null);

/**
 * Every figure of a period, from the entries and orders behind it. Amounts are exact; the divisions are not rounded.
 * Null means there is nothing to divide by yet, which is not the same as zero.
 */
export function kpis({ entries, orders, time, period }: { entries: readonly Entry[]; orders: readonly Order[]; time: readonly TimeEntry[]; period: Period }) {
  const within = (day: string | null) => day !== null && day >= period.from && day <= period.to;

  const totals: Record<EntryGroup, number> = { income: 0, product: 0, shipping: 0, fees: 0, ads: 0, other: 0 };
  const open = new Set(orders.filter(isOpen).map(({ id }) => id));
  let sales = 0;
  /** What the orders still on their way have cost, ads aside. */
  let unsettled = 0;
  for (const { type, day, main_minor, order_id } of entries) {
    if (!within(day)) continue;
    const group = GROUP[type];
    totals[group] += main_minor;
    if (type === 'sale') sales += main_minor;
    if (group !== 'income' && group !== 'ads' && order_id !== null && open.has(order_id)) unsettled += main_minor;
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

  // A cost that names no order may be of one still on its way: with many of those, a finished one would seem to cost more than it did.
  const isSettled = finished >= ENOUGH_ORDERS && orders.filter((order) => isOpen(order) && within(order.placed_on)).length * 2 <= finished;

  // NOTE: one payment for several orders says nothing of which ones, so with one there is nothing to miss.
  const costs = new Map<string | null, number>();
  for (const { type, order_id, main_minor } of entries) if (GROUP[type] === 'product') costs.set(order_id, (costs.get(order_id) ?? 0) + main_minor);
  const uncosted = costs.has(null) ? 0 : arrived.filter(({ id }) => (costs.get(id) ?? 0) <= 0).length;

  const minutes = time.reduce((sum, entry) => (within(entry.day) ? sum + entry.minutes : sum), 0);
  const waited = arrived.reduce((sum, order) => sum + (Date.parse(order.delivered_on ?? '') - Date.parse(order.placed_on)) / 86_400_000, 0);
  const rate = (count: number): Rate => (finished < ENOUGH_ORDERS ? 'too_few' : count / finished);

  return {
    cameIn, parts, wentOut, kept, sales,
    placed, delivered, returned, finished, minutes,
    /** How many of the delivered have no cost of their product among those entries, on any day: what was kept is less than it says. */
    uncosted,
    margin: over(kept, cameIn),
    /** What each peso of ads brought back. */
    perAd: over(sales, parts.ads),
    adsPerOrder: over(parts.ads, placed),
    /** The most that ads can cost per order before losing money: what a finished order leaves without counting them. Null until enough have finished. */
    breakEvenAds: isSettled ? (sales - (wentOut - parts.ads - unsettled)) / finished : null,
    averageOrder: over(arrived.reduce((sum, order) => sum + order.amount_minor, 0), delivered),
    daysToDeliver: over(waited, delivered),
    perHour: over(kept * 60, minutes),
    deliveryRate: rate(delivered),
    returnRate: rate(returned),
  };
}

export type Kpis = ReturnType<typeof kpis>;

/** Money was put in, but no order has ended: nobody can say yet whether it was worth it. */
export const isTooSoon = ({ cameIn, finished }: Pick<Kpis, 'cameIn' | 'finished'>) => cameIn === 0 && finished === 0;

/** The figures of each product, and of what belongs to none, so that they add up to the total. The one that leaves most goes first. */
export function productsOf(period: Period, entries: readonly (Entry & { product_id: string | null })[], orders: readonly (Order & { product_id: string })[]) {
  const inPeriod = entries.filter(({ day }) => day >= period.from && day <= period.to);
  return [...new Set([...inPeriod, ...orders].map(({ product_id }) => product_id))]
    .map((id) => {
      const own = <T extends { product_id: string | null }>(rows: readonly T[]) => rows.filter(({ product_id }) => product_id === id);
      return { id, ...kpis({ entries: own(inPeriod), orders: own(orders), time: [], period }) };
    })
    .sort((a, b) => b.kept - a.kept);
}

/** What the orders on their way will bring if they arrive. Never part of the profit. */
export function pendingMoney(orders: readonly Order[]): { orders: number; minor: number } {
  const open = orders.filter(isOpen);
  return { orders: open.length, minor: open.reduce((sum, order) => sum + order.amount_minor, 0) };
}
