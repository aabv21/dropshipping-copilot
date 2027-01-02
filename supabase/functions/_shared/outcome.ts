import { unitEconomics } from './decision/money.ts';
import { account, type Costs } from './decision/verdict.ts';
import type { Entry, Order, OrderState } from './kpis.ts';
import { type EntryGroup, type EntryType, GROUP } from './ledger.ts';

/** A product being tested with ads: what may be lost, and its days. The columns are named as in the database. */
export interface Test {
  id: string; product_id: string; loss_limit: number; daily: number; started_on: string; stopped_on: string | null; own_budget: number | null;
  /** The person said that, up to this day, all they spent on ads is written: a day with nothing had no ads. */
  ads_complete_to: string | null;
}
export type TestEntry = Entry & {
  product_id: string | null;
  /** Meta says that it was spent, and it isn't in the ledger yet. With 0, it hasn't closed that day. */
  isPending?: true;
};
/** What Meta says was spent and isn't in the ledger yet, to be counted with what is. */
export const pendingEntries = (rows: readonly Pick<TestEntry, 'day' | 'main_minor' | 'product_id'>[]): TestEntry[] => rows.map((row) => ({ ...row, type: 'ad_spend', order_id: null, isPending: true }));
/** `campaign_id` and `ad_number` say which ad it came from. Null when nobody said. */
export type TestOrder = Order & { product_id: string; units: number; campaign_id: string | null; ad_number: number | null };
/** The costs that can be taken from the numbers of the product when nobody wrote them down. */
export type CostPart = 'product' | 'shipping' | 'fees';

export interface TestFigures {
  spent: number;
  /** What of that Meta says and isn't in the ledger yet, by day. With 0, it hasn't closed that day. */
  pending: ReadonlyMap<string, number>;
  placed: number; arrived: number; back: number; onRoad: number;
  /** Null with no orders. */
  adsPerOrder: number | null;
  /** How many each of its ads brought, and the ones that don't say. */
  byAd: ReadonlyMap<number, number>; untold: string[];
  days: ReadonlyMap<string, { spent: number; orders: number }>;
  /** The last day one of its orders arrived or came back. */
  lastClosed: string | null;
  /** The days with no ads written, up to yesterday or to its last one. It is more often one that was forgotten than one with no ads. */
  unwritten: string[];
  cameIn: number; parts: Record<Exclude<EntryGroup, 'income'>, number>; kept: number;
  /** Costs taken from the numbers of the product. */
  supposed: CostPart[];
  /** Costs nobody knows: what was kept is less than it says. */
  missing: CostPart[];
  /** Costs that were written, but for less than the numbers of the product say, and by how much. Either they were cheaper or one was forgotten. */
  short: ReadonlyMap<CostPart, number>;
}

/** From this many deliveries on, money kept says something about the product and not about luck. */
export const ENOUGH_DELIVERED = 10;
/** So many days after stopping, an order still on its way no longer keeps anyone waiting. */
export const WAIT_DAYS = 30;
/** With fewer orders, one more or one less changes everything. */
export const ENOUGH_PLACED = 3;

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

const DAY = 86_400_000;
const daysFrom = (from: string, to: string) => Array.from({ length: Math.max(0, (Date.parse(to) - Date.parse(from)) / DAY + 1) }, (_day, index) => new Date(Date.parse(from) + index * DAY).toISOString().slice(0, 10));

const sum = (entries: readonly Entry[]) => entries.reduce((total, { main_minor }) => total + main_minor, 0);

/**
 * What is of a test, among everything of the person. An order counts for the test it was placed in, and so does all it costs, whenever it is
 * paid. A cost with no order counts on the days of the test. `tests` are the others of the person: a day shared by two is of the last one
 * that began. `orders` needs all those of the product since the test began.
 */
export function ofTest({ product_id: product, started_on: from, stopped_on: to }: Pick<Test, 'product_id' | 'started_on' | 'stopped_on'>, orders: readonly Pick<TestOrder, 'id' | 'product_id' | 'placed_on'>[], tests: readonly Pick<Test, 'product_id' | 'started_on'>[] = []) {
  const later = tests.filter((other) => other.product_id === product && other.started_on > from).map((other) => other.started_on);
  const within = (day: string) => day >= from && (to === null || day <= to) && later.every((next) => day < next);
  const isOrder = (order: Pick<TestOrder, 'product_id' | 'placed_on'>) => order.product_id === product && within(order.placed_on);
  const ids = new Set(orders.filter(isOrder).map(({ id }) => id));
  const isEntry = ({ product_id, order_id = null, day }: { product_id: string | null; order_id?: string | null; day: string }) => (order_id === null ? product_id === product && within(day) : ids.has(order_id));
  return { within, isOrder, isEntry };
}

/** What a test has spent and left, of what `ofTest` says is its own. */
export function testFigures(test: Test, { entries, orders, costs, today, tests = [] }: { entries: readonly TestEntry[]; orders: readonly TestOrder[]; costs: Costs; today: string; tests?: readonly Test[] }): TestFigures {
  const { id, started_on: from, stopped_on: to, ads_complete_to: complete } = test;
  const { within, isOrder, isEntry } = ofTest(test, orders, tests);
  const placed = orders.filter((order) => isOrder(order) && order.state !== 'cancelled');
  const counted = entries.filter(isEntry);

  const totals: Record<EntryGroup, number> = { income: 0, product: 0, shipping: 0, fees: 0, ads: 0, other: 0 };
  const days = new Map<string, { spent: number; orders: number }>();
  const onDay = (day: string) => days.get(day) ?? { spent: 0, orders: 0 };
  const pending = new Map<string, number>();
  for (const { type, day, main_minor, isPending } of counted) {
    totals[GROUP[type]] += main_minor;
    if (isPending === true) pending.set(day, (pending.get(day) ?? 0) + main_minor);
    if (type === 'ad_spend') days.set(day, { ...onDay(day), spent: onDay(day).spent + main_minor });
  }
  for (const { placed_on: day } of placed) days.set(day, { ...onDay(day), orders: onDay(day).orders + 1 });

  const unwritten = daysFrom(from, to ?? today).filter((day) => within(day) && (to !== null || day < today) && (complete === null || day > complete) && onDay(day).spent <= 0 && !pending.has(day));

  const supposed = new Set<CostPart>();
  const missing = new Set<CostPart>();
  const short = new Map<CostPart, number>();
  for (const { part, types, cost } of SUPPOSED) {
    const written = counted.filter(({ type }) => types.includes(type));
    const lacking = placed.filter(({ id }) => sum(written.filter(({ order_id }) => order_id === id)) <= 0).map((order) => cost(order, costs)).filter((amount) => amount !== undefined);
    if (lacking.length === 0) continue;
    const known = lacking.filter((amount) => amount !== null);
    if (known.length < lacking.length) {
      missing.add(part);
      continue;
    }
    // One payment for all of them says more than the numbers of the product. With less than half of what those say, it is of only some: a sample.
    const paid = Math.max(0, sum(written.filter(({ order_id }) => order_id === null)));
    const expected = known.reduce((total, amount) => total + amount, 0);
    if (paid > 0 && paid * 2 >= expected) {
      // Up to a tenth less is a discount, or numbers that were a little high.
      if ((expected - paid) * 10 > expected) short.set(part, (short.get(part) ?? 0) + expected - paid);
      continue;
    }
    supposed.add(part);
    totals[part] += expected - paid;
  }

  const byAd = new Map<number, number>();
  // What starts with a campaign has its id. The ad of another one says nothing here.
  const told = (order: TestOrder) => (order.campaign_id === id ? order.ad_number : null);
  for (const number of placed.flatMap((order) => told(order) ?? [])) byAd.set(number, (byAd.get(number) ?? 0) + 1);

  const { income: cameIn, ...parts } = totals;
  const count = (wanted: OrderState) => placed.filter(({ state }) => state === wanted).length;
  const [arrived, back] = [count('delivered'), count('returned')];
  return {
    spent: parts.ads, pending, placed: placed.length, arrived, back, onRoad: placed.length - arrived - back,
    adsPerOrder: placed.length === 0 ? null : parts.ads / placed.length,
    byAd, untold: placed.filter((order) => told(order) === null).map((order) => order.id),
    days, lastClosed: placed.flatMap(({ delivered_on, returned_on }) => returned_on ?? delivered_on ?? []).sort().at(-1) ?? null,
    unwritten, cameIn, parts, kept: cameIn - Object.values(parts).reduce((total, part) => total + part, 0),
    supposed: [...supposed], missing: [...missing], short,
  };
}

/** The most an order may cost in ads, by the numbers of the product. Null while one of them is missing. */
export function mostPerOrder(costs: Costs): number | null {
  const rest = account(costs);
  return rest === null || costs.cost === null ? null : Math.max(0, unitEconomics({ ...rest, cost: costs.cost }).adRoom);
}

/** What may have been spent, with the days nobody wrote as the person planned them. The notices of the limit count the same way. */
export const mayHaveSpent = ({ daily }: Test, { spent, unwritten }: Pick<TestFigures, 'spent' | 'unwritten'>): number => spent + unwritten.length * daily;

/** From here on, a test whose orders cost too much is going badly: what three orders may cost, and never the first coins of a product that has no room for ads. */
export const stopTestAt = ({ most, limit }: { most: number; limit: number }): number => Math.max(ENOUGH_PLACED * most, limit / 4);

/** How a running test goes. `most` is what an order may cost. */
export function health({ loss_limit: limit }: Test, { spent, placed, unwritten }: Pick<TestFigures, 'spent' | 'placed' | 'unwritten'>, most: number | null): 'good' | 'early' | 'bad' | 'limit' | 'unknown' | 'unwritten' {
  if (spent >= limit) return 'limit';
  if (most !== null && spent > most * placed && spent >= stopTestAt({ most, limit })) return 'bad';
  // More ads can only make it worse, so anything better has to wait for them.
  if (unwritten.length > 0) return 'unwritten';
  if (most === null) return 'unknown';
  return spent <= most * placed && placed >= ENOUGH_PLACED ? 'good' : 'early';
}

/** How many orders still have to arrive or come back before the test can be judged: nine of every ten. */
export const stillToClose = ({ placed, arrived, back }: Pick<TestFigures, 'placed' | 'arrived' | 'back'>): number => Math.max(0, Math.ceil((placed * 9) / 10) - arrived - back);

export function phase({ stopped_on }: Test, figures: TestFigures, today: string): 'running' | 'waiting' | 'finished' {
  if (stopped_on === null) return 'running';
  const waited = (Date.parse(today) - Date.parse(stopped_on)) / DAY;
  return stillToClose(figures) === 0 || waited >= WAIT_DAYS ? 'finished' : 'waiting';
}

/** From the one that needs an answer first to the one that only needs time. */
const URGENT = ['limit', 'bad', 'unwritten', 'unknown', 'early', 'good'];
/** The tests that aren't over, the most urgent first. */
export function underWay<T extends { phase: ReturnType<typeof phase>; health: ReturnType<typeof health> }>(tested: readonly T[]): T[] {
  const placeOf = ({ phase: now, health: goes }: T) => (now === 'running' ? URGENT.indexOf(goes) : URGENT.length);
  return tested.filter(({ phase: now }) => now !== 'finished').sort((a, b) => placeOf(a) - placeOf(b));
}

/** The day the result of a finished test could be known. */
export function finishedOn({ stopped_on }: Test, figures: Pick<TestFigures, 'placed' | 'arrived' | 'back' | 'lastClosed'>): string {
  const stopped = stopped_on ?? '';
  if (stillToClose(figures) > 0) return new Date(Date.parse(stopped) + WAIT_DAYS * DAY).toISOString().slice(0, 10);
  return figures.lastClosed !== null && figures.lastClosed > stopped ? figures.lastClosed : stopped;
}

/** Whether the days with no ads written could change how the test went. */
export function lacksAds(test: Test, figures: TestFigures): boolean {
  const { spent, kept, unwritten } = figures;
  const most = mayHaveSpent(test, figures);
  if (unwritten.length === 0) return false;
  return spent === 0 || (kept > 0 ? kept <= most - spent : most * 2 >= test.loss_limit);
}

/** What was kept if the costs that seem to be missing were forgotten. */
export const leastKept = ({ kept, short }: Pick<TestFigures, 'kept' | 'short'>): number => [...short.values()].reduce((left, less) => left - less, kept);

/** How a test went. It is never stored: a correction in the accounts changes it. */
export function outcome(test: Test, figures: TestFigures, today: string): 'won' | 'lost' | 'inconclusive' | 'pending' {
  if (phase(test, figures, today) !== 'finished') return 'pending';
  const { kept, arrived, missing, spent } = figures;
  if (leastKept(figures) > 0 && arrived >= ENOUGH_DELIVERED && missing.length === 0 && !lacksAds(test, figures)) return 'won';
  // A cost nobody knows, or wrote, only makes it worse.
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
