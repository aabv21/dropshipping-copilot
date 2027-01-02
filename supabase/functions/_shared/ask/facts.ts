import { type AdNow, adviceOf } from '../campaign/compare.ts';
import { moveDay } from '../days.ts';
import { adsNeeded, maxProductCost, minPrice, perSale, unitEconomics, works } from '../decision/money.ts';
import { account, type Costs, type Verdict } from '../decision/verdict.ts';
import { type Entry, isTooSoon, kpis, productsOf } from '../kpis.ts';
import type { EntryGroup } from '../ledger.ts';
import { type CostPart, type health, mostPerOrder, type phase, type Test, type TestFigures, type TestOrder, underWay } from '../outcome.ts';

/** What can be asked from any screen, about a product, and about one being tested. */
export const GENERAL = ['month', 'sold', 'todo', 'tests', 'budget', 'best', 'how', 'ads_per_order', 'shipping'] as const;
export const OF_PRODUCT = ['why', 'change', 'most_per_order', 'costs_most'] as const;
export const OF_TEST = ['test_now', 'when_stop', 'limit_left'] as const;
export const QUESTION_KEYS = [...OF_TEST, ...OF_PRODUCT, ...GENERAL] as const;
export type QuestionKey = (typeof QUESTION_KEYS)[number];

export interface KnownTest {
  test: Test; name: string; figures: Pick<TestFigures, 'spent' | 'unwritten'>; most: number | null; ads: AdNow[] | null;
  health: ReturnType<typeof health>; phase: ReturnType<typeof phase>;
}
/** A product of the radar. Its costs already have what really happens with the orders of the person. `isAside` is one they said no to. */
export interface KnownProduct { id: string; name: string; verdict: Verdict; costs: Costs; ownAds: number | null; isAside: boolean }

/** All that an answer can come from. `entries` and `orders` begin on `from`: this month and the two before. */
export interface Known {
  today: string; from: string;
  entries: readonly (Entry & { id: string; product_id: string | null; reverses: string | null })[];
  orders: readonly TestOrder[];
  /** Orders that should have arrived by now. */
  late: number;
  /** Every test, also those that ended. */
  tested: readonly KnownTest[];
  budget: { tests: number; free: number } | null;
  products: readonly KnownProduct[];
  names: ReadonlyMap<string, string>;
}

type Step =
  /** `ads` when none of those still on is worth it. */
  | { do: 'stop'; product: string; id: string; why: 'limit' | 'bad' | 'ads'; left: number }
  | { do: 'stop_ad' | 'start_ad'; product: string; id: string; ad: number; angle: AdNow['angle']; spent: number; orders: number }
  | { do: 'write_ads' | 'test'; product: string; id: string }
  | { do: 'confirm'; orders: number }
  | { do: 'check' };
export interface TestSaid { id: string; about: string; product: string; health: ReturnType<typeof health> | 'waiting'; spent: number; limit: number; left: number; most: number | null; unwritten: number }

/** An answer: figures the app worked out, with no words. Amounts are in pesos. */
export type Fact =
  /** `kept` is null while no order has ended. */
  | { key: 'month'; month: string; kept: number | null; cameIn: number; wentOut: number; most: CostGroup | null; mostAmount: number; delivered: number; expenses: number; uncosted: number }
  /** The orders that were placed, by when, whatever happened to them later. */
  | { key: 'sold'; times: { when: 'today' | 'yesterday' | 'week' | 'month'; orders: number; amount: number }[] }
  | { key: 'todo'; steps: Step[] }
  | { key: 'tests'; tests: TestSaid[] }
  | { key: 'budget'; tests: number; free: number }
  | { key: 'best'; id: string; product: string; kept: number; delivered: number; from: string }
  | { key: 'ads_per_order' | 'shipping'; amount: number; orders: number; from: string }
  | { key: 'how' }
  | ({ key: 'when_stop' | 'limit_left' } & Pick<TestSaid, 'spent' | 'limit' | 'left' | 'most' | 'unwritten'>)
  /** What each order leaves before ads, and what getting one takes. Null while the account isn't complete. */
  | { key: 'product'; id: string; product: string; verdict: Verdict['key']; why: string | null; score: number; beforeAds: number | null; adsNeeded: number | null; guessedAds: boolean }
  | { key: 'change'; works: boolean; maxCost: number | null; cost: number | null; minPrice: number | null; price: number }
  | { key: 'most_per_order'; amount: number }
  | { key: 'costs_most'; part: CostPart | 'ads'; amount: number; price: number; guessedAds: boolean }
  | { key: 'what_if'; price: number; cost: number; beforeAds: number; adsNeeded: number; guessedAds: boolean; works: boolean }
  /** Not known yet: what is missing depends on what was asked. */
  | { key: 'nothing'; about: QuestionKey };
type CostGroup = Exclude<EntryGroup, 'income'>;

const largest = <K extends string>(parts: Record<K, number>): [K, number] => (Object.entries(parts) as [K, number][]).reduce((most, one) => (one[1] > most[1] ? one : most));

function ofMonth({ today, entries, orders }: Known): Fact | null {
  const month = today.slice(0, 7);
  // Days are compared as text, so the 31st is the end of any month.
  const period = { from: `${month}-01`, to: `${month}-31` };
  const figures = kpis({ entries, orders, time: [], period });
  const { kept, cameIn, wentOut, parts, delivered, uncosted } = figures;
  if (cameIn === 0 && wentOut === 0) return null;
  const [most, mostAmount] = largest(parts);
  const cancelled = new Set(entries.map(({ reverses }) => reverses));
  const expenses = entries.filter(({ id, type, day, reverses }) => day >= period.from && type !== 'sale' && type !== 'other_income' && reverses === null && !cancelled.has(id)).length;
  return { key: 'month', month, kept: isTooSoon(figures) ? null : kept, cameIn, wentOut, most: mostAmount > 0 ? most : null, mostAmount, delivered, expenses, uncosted };
}

function ofSales({ today, orders }: Known): Fact | null {
  const placed = orders.filter(({ state }) => state !== 'cancelled');
  if (placed.length === 0) return null;
  const during = (when: Extract<Fact, { key: 'sold' }>['times'][number]['when'], from: string, to = today) => {
    const mine = placed.filter(({ placed_on: day }) => day >= from && day <= to);
    return { when, orders: mine.length, amount: mine.reduce((sum, { amount_minor }) => sum + amount_minor, 0) };
  };
  const yesterday = moveDay(today, -1);
  return { key: 'sold', times: [during('today', today), during('yesterday', yesterday, yesterday), during('week', moveDay(today, -6)), during('month', `${today.slice(0, 7)}-01`)] };
}

function toDo({ late, tested, budget, products }: Known): Fact {
  const running = underWay(tested).filter(({ phase: now }) => now === 'running');
  const wasTested = new Set(tested.map(({ test }) => test.product_id));
  const [best] = products
    .filter(({ id, isAside, verdict: { key } }) => !isAside && !wasTested.has(id) && (key === 'test' || key === 'promising'))
    .sort((a, b) => b.verdict.score.total - a.verdict.score.total);
  // What may already be losing money goes first, and nothing that has to be paid is proposed without the money for it.
  const next: Step[] = budget?.tests === 0 ? [] : best === undefined || budget === null ? [{ do: 'check' }] : [{ do: 'test', product: best.name, id: best.id }];
  return { key: 'todo', steps: [
    ...running.flatMap(({ health: goes, name, test, figures: { spent }, ads }): Step[] => {
      const about = { product: name, id: test.product_id };
      const { stop, again, isOver } = adviceOf(ads ?? []);
      const oneOf = (what: 'stop_ad' | 'start_ad') => (ad: AdNow): Step => ({ do: what, ...about, ad: ad.number, angle: ad.angle, spent: ad.spent, orders: ad.orders });
      const why = goes === 'limit' || goes === 'bad' ? goes : isOver ? 'ads' : null;
      if (why !== null) return [{ do: 'stop', ...about, why, left: Math.max(0, test.loss_limit - spent) }];
      return [
        ...stop.map(oneOf('stop_ad')), ...again.map(oneOf('start_ad')),
        ...(goes === 'unwritten' ? [{ do: 'write_ads', ...about } as const] : []),
      ];
    }),
    ...(late > 0 ? [{ do: 'confirm', orders: late } as const] : []),
    ...next,
  ] };
}

const said = ({ test, name, figures: { spent, unwritten }, most, health: goes, phase: now }: KnownTest): TestSaid => ({
  id: test.id, about: test.product_id, product: name, health: now === 'running' ? goes : 'waiting', spent, limit: test.loss_limit, left: Math.max(0, test.loss_limit - spent), most, unwritten: unwritten.length,
});

/** About the business, over the three months the app reads. */
function ofBusiness(key: 'best' | 'ads_per_order' | 'shipping', { from, today, entries, orders, names }: Known): Fact | null {
  const period = { from, to: today };
  if (key === 'best') {
    const best = productsOf(period, entries, orders).find(({ id, finished, cameIn }) => id !== null && !isTooSoon({ finished, cameIn }));
    return best === undefined || best.id === null ? null : { key, id: best.id, product: names.get(best.id) ?? '', kept: best.kept, delivered: best.delivered, from };
  }
  const { parts, placed } = kpis({ entries, orders, time: [], period });
  const spent = key === 'shipping' ? parts.shipping : parts.ads;
  return placed === 0 || spent <= 0 ? null : { key, amount: Math.round(spent / placed), orders: placed, from };
}

function ofProduct(key: (typeof OF_PRODUCT)[number], { id, name, verdict, costs, ownAds }: KnownProduct): Fact | null {
  const rest = account(costs);
  const lines = rest === null || costs.cost === null ? null : { ...rest, cost: costs.cost };
  const guessedAds = ownAds === null;
  switch (key) {
    case 'why':
      return {
        key: 'product', id, product: name, verdict: verdict.key, why: 'why' in verdict ? verdict.why : null, score: verdict.score.total,
        beforeAds: lines && unitEconomics(lines).beforeAds, adsNeeded: lines && Math.round(adsNeeded(lines.price, ownAds)), guessedAds,
      };
    case 'change':
      return rest && { key, works: lines !== null && works(lines, ownAds), maxCost: maxProductCost(rest, ownAds), cost: costs.cost, minPrice: lines && minPrice(lines, ownAds), price: rest.price };
    case 'most_per_order': {
      const amount = mostPerOrder(costs);
      return amount === null ? null : { key, amount };
    }
    case 'costs_most': {
      if (lines === null) return null;
      const { product, shipping, fees, ads } = perSale(lines, adsNeeded(lines.price, ownAds));
      const [part, amount] = largest({ product, shipping, fees, ads });
      return { key, part, amount, price: lines.price, guessedAds };
    }
  }
}

function find(key: QuestionKey, known: Known, about: string | undefined): Fact | null | undefined {
  switch (key) {
    case 'month': return ofMonth(known);
    case 'sold': return ofSales(known);
    case 'todo': return toDo(known);
    case 'budget': return known.budget && { key, tests: known.budget.tests, free: known.budget.free };
    case 'how': return { key };
    case 'best': case 'ads_per_order': case 'shipping': return ofBusiness(key, known);
    case 'why': case 'change': case 'most_per_order': case 'costs_most': {
      const product = known.products.find(({ id }) => id === about);
      return product && ofProduct(key, product);
    }
    case 'tests': {
      const tests = underWay(known.tested).map(said);
      return tests.length === 0 ? null : { key, tests };
    }
    case 'test_now': case 'when_stop': case 'limit_left': {
      const running = known.tested.find(({ test, phase: now }) => test.product_id === about && now === 'running');
      if (running === undefined) return null;
      if (key === 'test_now') return { key: 'tests', tests: [said(running)] };
      const { spent, limit, left, most, unwritten } = said(running);
      return { key, spent, limit, left, most, unwritten };
    }
  }
}

/** The answer to a question. `about` is the product it is asked of. */
export const factOf = (key: QuestionKey, known: Known, about?: string): Fact => find(key, known, about) ?? { key: 'nothing', about: key };

/** How the account of a product would be with other numbers. The payment services charge a share of the price, so that one moves with it. */
export function whatIf(costs: Costs, changes: Partial<Costs>, ownAds: number | null): Fact {
  const price = changes.price ?? costs.price;
  const fees = changes.fees ?? (costs.fees === null || costs.price === null || price === null ? null : Math.round((costs.fees / costs.price) * price));
  const changed = { ...costs, ...changes, fees };
  const rest = account(changed);
  if (rest === null || changed.cost === null) return { key: 'nothing', about: 'change' };
  const lines = { ...rest, cost: changed.cost };
  return { key: 'what_if', price: lines.price, cost: lines.cost, beforeAds: unitEconomics(lines).beforeAds, adsNeeded: Math.round(adsNeeded(lines.price, ownAds)), guessedAds: ownAds === null, works: works(lines, ownAds) };
}
