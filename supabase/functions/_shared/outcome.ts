import { unitEconomics } from './decision/money.ts';
import { account, type Costs } from './decision/verdict.ts';
import type { Entry, Order, OrderState } from './kpis.ts';
import { type EntryGroup, type EntryType, GROUP } from './ledger.ts';

/** A product being tested with ads: what may be lost, and its days. The columns are named as in the database. */
export interface Test { id: string; product_id: string; loss_limit: number; daily: number; started_on: string; stopped_on: string | null; own_budget: number | null }
export type TestEntry = Entry & { product_id: string | null };
export type TestOrder = Order & { product_id: string; units: number };
/** The costs that can be taken from the numbers of the product when nobody wrote them down. */
export type CostPart = 'product' | 'shipping' | 'fees';

export interface TestFigures {
  spent: number;
  placed: number; arrived: number; back: number; onRoad: number;
  /** Null with no orders. */
  adsPerOrder: number | null;
  days: ReadonlyMap<string, { spent: number; orders: number }>;
  cameIn: number; parts: Record<Exclude<EntryGroup, 'income'>, number>; kept: number;
  /** Costs taken from the numbers of the product. */
  supposed: CostPart[];
  /** Costs nobody knows: what was kept is less than it says. */
  missing: CostPart[];
}

/** From this many deliveries on, money kept says something about the product and not about luck. */
export const ENOUGH_DELIVERED = 10;
/** So many days after stopping, an order still on its way no longer keeps anyone waiting. */
export const WAIT_DAYS = 30;
/** With fewer orders, one more or one less changes everything. */
const ENOUGH_PLACED = 3;

const hasLeft = (state: OrderState) => state === 'shipped' || state === 'delivered' || state === 'returned';

/** What each order costs, by the numbers of its product. Undefined when that order doesn't cost it, null when nobody knows. */
const SUPPOSED: readonly { part: CostPart; types: readonly EntryType[]; cost: (order: TestOrder, costs: Costs) => number | null | undefined }[] = [
  {
    part: 'product', types: ['product_cost'],
    cost: ({ state, units }, { cost, resells }) => (state === 'delivered' || (state === 'returned' && !resells) ? cost && cost * units : undefined),
  },
  { part: 'shipping', types: ['shipping'], cost: ({ state }, { shipping }) => (hasLeft(state) ? shipping : undefined) },
  { part: 'shipping', types: ['return_shipping'], cost: ({ state }, { back }) => (state === 'returned' ? back : undefined) },
  {
    part: 'fees', types: ['payment_fee', 'platform_fee'],
    cost: ({ state, amount_minor }, { fees, price }) => (state !== 'delivered' ? undefined : fees === null || price === null ? null : Math.round((fees / price) * amount_minor)),
  },
];

const sum = (entries: readonly Entry[]) => entries.reduce((total, { main_minor }) => total + main_minor, 0);

/**
 * What a test has spent and left. An order counts for the test it was placed in, and so does all it costs, whenever it is paid. A cost
 * with no order counts on the days of the test. `tests` are the others of the person: a day shared by two is of the last one that began.
 */
export function testFigures(test: Test, { entries, orders, costs, tests = [] }: { entries: readonly TestEntry[]; orders: readonly TestOrder[]; costs: Costs; tests?: readonly Test[] }): TestFigures {
  const { product_id: product, started_on: from, stopped_on: to } = test;
  const later = tests.filter((other) => other.product_id === product && other.started_on > from).map((other) => other.started_on);
  const within = (day: string) => day >= from && (to === null || day <= to) && later.every((next) => day < next);

  const mine = orders.filter((order) => order.product_id === product && within(order.placed_on));
  const placed = mine.filter(({ state }) => state !== 'cancelled');
  const ids = new Set(mine.map(({ id }) => id));
  const counted = entries.filter(({ product_id, order_id, day }) => (order_id === null ? product_id === product && within(day) : ids.has(order_id)));

  const totals: Record<EntryGroup, number> = { income: 0, product: 0, shipping: 0, fees: 0, ads: 0, other: 0 };
  const days = new Map<string, { spent: number; orders: number }>();
  const onDay = (day: string) => days.get(day) ?? { spent: 0, orders: 0 };
  for (const { type, day, main_minor } of counted) {
    totals[GROUP[type]] += main_minor;
    if (type === 'ad_spend') days.set(day, { ...onDay(day), spent: onDay(day).spent + main_minor });
  }
  for (const { placed_on: day } of placed) days.set(day, { ...onDay(day), orders: onDay(day).orders + 1 });

  const supposed = new Set<CostPart>();
  const missing = new Set<CostPart>();
  for (const { part, types, cost } of SUPPOSED) {
    const written = counted.filter(({ type }) => types.includes(type));
    // One payment for all of them: which order it was for doesn't matter.
    if (sum(written.filter(({ order_id }) => order_id === null)) > 0) continue;
    for (const order of placed) {
      if (sum(written.filter(({ order_id }) => order_id === order.id)) > 0) continue;
      const amount = cost(order, costs);
      if (amount === undefined) continue;
      (amount === null ? missing : supposed).add(part);
      totals[part] += amount ?? 0;
    }
  }

  const { income: cameIn, ...parts } = totals;
  const count = (wanted: OrderState) => placed.filter(({ state }) => state === wanted).length;
  const [arrived, back] = [count('delivered'), count('returned')];
  return {
    spent: parts.ads, placed: placed.length, arrived, back, onRoad: placed.length - arrived - back,
    adsPerOrder: placed.length === 0 ? null : parts.ads / placed.length,
    days, cameIn, parts, kept: cameIn - Object.values(parts).reduce((total, part) => total + part, 0),
    supposed: [...supposed], missing: [...missing],
  };
}

/** The most an order may cost in ads, by the numbers of the product. Null while one of them is missing. */
export function mostPerOrder(costs: Costs): number | null {
  const rest = account(costs);
  return rest === null || costs.cost === null ? null : Math.max(0, unitEconomics({ ...rest, cost: costs.cost }).adRoom);
}

/** How a running test goes. `most` is what an order may cost. */
export function health({ loss_limit: limit }: Test, { spent, placed }: Pick<TestFigures, 'spent' | 'placed'>, most: number | null): 'good' | 'early' | 'bad' | 'limit' | 'unknown' {
  if (spent >= limit) return 'limit';
  if (most === null) return 'unknown';
  if (spent <= most * placed) return placed >= ENOUGH_PLACED ? 'good' : 'early';
  // What three orders may cost, and never with the first coins of a product that has no room for ads.
  return spent >= Math.max(ENOUGH_PLACED * most, limit / 4) ? 'bad' : 'early';
}

/** How many orders still have to arrive or come back before the test can be judged: nine of every ten. */
export const stillToClose = ({ placed, arrived, back }: Pick<TestFigures, 'placed' | 'arrived' | 'back'>): number => Math.max(0, Math.ceil((placed * 9) / 10) - arrived - back);

export function phase({ stopped_on }: Test, figures: TestFigures, today: string): 'running' | 'waiting' | 'finished' {
  if (stopped_on === null) return 'running';
  const waited = (Date.parse(today) - Date.parse(stopped_on)) / 86_400_000;
  return stillToClose(figures) === 0 || waited >= WAIT_DAYS ? 'finished' : 'waiting';
}

/** How a test went. It is never stored: a correction in the accounts changes it. */
export function outcome(test: Test, figures: TestFigures, today: string): 'won' | 'lost' | 'inconclusive' | 'pending' {
  if (phase(test, figures, today) !== 'finished') return 'pending';
  const { kept, arrived, missing, spent } = figures;
  if (kept > 0 && arrived >= ENOUGH_DELIVERED && missing.length === 0) return 'won';
  // A cost nobody knows only makes it worse.
  return kept < 0 && spent * 2 >= test.loss_limit ? 'lost' : 'inconclusive';
}

/** What the running tests may still spend. */
export const heldByTests = (tests: readonly { test: Test; figures: Pick<TestFigures, 'spent'> }[]): number =>
  tests.reduce((held, { test, figures }) => held + (test.stopped_on === null ? Math.max(0, test.loss_limit - figures.spent) : 0), 0);

/** Ads paid with the money for tests, and those of each winner that has money of its own, once its test was over. */
export function adsForTests(entries: readonly TestEntry[], tests: readonly Test[]): { tests: number; grown: ReadonlyMap<string, number> } {
  const grown = new Map<string, number>();
  let forTests = 0;
  for (const { type, day, main_minor, product_id } of entries) {
    if (type !== 'ad_spend') continue;
    const last = tests.filter((test) => test.product_id === product_id && test.started_on <= day).reduce<Test | null>((a, b) => (a !== null && a.started_on > b.started_on ? a : b), null);
    if (product_id !== null && last !== null && last.own_budget !== null && last.stopped_on !== null && day > last.stopped_on) grown.set(product_id, (grown.get(product_id) ?? 0) + main_minor);
    else forTests += main_minor;
  }
  return { tests: forTests, grown };
}
