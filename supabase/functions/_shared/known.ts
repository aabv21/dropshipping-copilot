import type { KnownProduct } from './ask/facts.ts';
import { testsAvailable } from './budget.ts';
import { type AdNow, compareAds } from './campaign/compare.ts';
import type { Angle } from './campaign/write.ts';
import { daysBetween } from './days.ts';
import type { Observation } from './decision/facts.ts';
import { type Answers, QUESTIONS } from './decision/score.ts';
import { type Case, type Costs, type Verdict, verdict } from './decision/verdict.ts';
import { ENOUGH_ORDERS, type Entry, kpis, type Order, type OrderState, type Period } from './kpis.ts';
import { type Learned, learned, type Lesson, type Reason, type Result } from './lessons.ts';
import type { NICHES, ORIGINS } from './niches.ts';
import { adsForTests, finishedOn, health, heldByTests, mostPerOrder, outcome, phase, type Test, type TestEntry, type TestFigures, testFigures, type TestOrder } from './outcome.ts';

// What is known of a business, from its rows. The screens and the assistant start from here, so both say the same.

export type Niche = (typeof NICHES)[number];
export type Origin = (typeof ORIGINS)[number];

/** The columns of a product being checked, and of what was seen of it, named as in the database. */
export type CheckColumns = Costs & {
  product_id: string; name_there: string | null; niche: string; origin: string; permit: string | null; dismissed_on: string | null; dismissed_why: string | null;
  products: { name: string };
} & { [Question in (typeof QUESTIONS)[number] as `q_${Question}`]: string | null };
export interface SeenColumns { product_id: string; source: string; country: string; day: string }

/** A product being checked: what was seen of it, what the person answered, and what it would cost them. */
export interface Check {
  id: string; name: string; nameThere: string | null; niche: Niche; origin: Origin;
  observations: Observation[]; answers: Answers; costs: Costs; permit: Case['permit'];
  dismissed: { day: string; why: string } | null;
}

export function toCheck(row: CheckColumns, seen: readonly SeenColumns[]): Check {
  const { price, cost, fees, shipping, back, arrives, resells } = row;
  // The database only accepts, for each page, the answer that page gives, and the words of each list.
  const observations = seen.filter(({ product_id, source, country }) => product_id === row.product_id && (source.endsWith('_here') || country === row.origin)) as unknown as Observation[];
  return {
    id: row.product_id, name: row.products.name, nameThere: row.name_there, niche: row.niche as Niche, origin: row.origin as Origin, observations,
    answers: Object.fromEntries(QUESTIONS.flatMap((question) => (row[`q_${question}`] === null ? [] : [[question, row[`q_${question}`]]]))),
    costs: { price, cost, fees, shipping, back, arrives, resells },
    permit: row.permit as Check['permit'],
    dismissed: row.dismissed_on === null ? null : { day: row.dismissed_on, why: row.dismissed_why ?? 'other' },
  };
}

/** Of every 100 orders, how many arrive, and what ads cost for each one placed. Null while there isn't enough to know. */
export interface Own { arrives: number | null; ads: number | null }

/** Of each sale, less than this in ads isn't believable for someone who sells with them. */
const LEAST_ADS = 0.05;

/** What the person's own sales say. */
export function ownFigures(entries: readonly Entry[], orders: readonly Order[], period: Period): Own {
  const { finished, deliveryRate, adsPerOrder, averageOrder } = kpis({ entries, orders, time: [], period });
  if (finished < ENOUGH_ORDERS || deliveryRate === 'too_few') return { arrives: null, ads: null };
  // With hardly any ads recorded, some are probably missing: setting money aside is safer than taking them for cheap.
  const isKnown = adsPerOrder !== null && averageOrder !== null && adsPerOrder >= averageOrder * LEAST_ADS;
  return { arrives: Math.max(1, Math.round(deliveryRate * 100)), ads: isKnown ? Math.round(adsPerOrder) : null };
}

/** What really happens with their orders takes the place of what they supposed. */
export const costsWith = (costs: Costs, own: Own | undefined): Costs => ({ ...costs, arrives: own?.arrives ?? costs.arrives });

const UNKNOWN: Costs = { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true };

/** The columns of a test. `price` is what it was sold for when it began, if the person had said. */
export type TestColumns = Test & { price: number | null; reason: string | null };

/** The ads a test began with, which has the same id. */
export interface CampaignColumns { id: string; ads: readonly { number: number; angle: string; used: boolean; spent_minor: number | null; contacts: number | null; stopped_on: string | null }[] }

/** A test and all that is known of it today. */
export interface Tested<T extends TestColumns = TestColumns> {
  test: T; name: string; figures: TestFigures;
  /** What each order may cost in ads. Null while the numbers of the product are missing. */
  most: number | null;
  health: ReturnType<typeof health>; phase: ReturnType<typeof phase>; outcome: ReturnType<typeof outcome>;
  /** How each of its ads goes against the others. Null when they weren't prepared here. */
  ads: AdNow[] | null;
  /** What the product has spent this month with money of its own. */
  ownSpent: number;
  /** What it teaches, once it won or lost. */
  result: Result | null;
}

function adsNow({ stopped_on: end, loss_limit: limit }: Test, ads: CampaignColumns['ads'], placed: TestFigures, most: number | null): AdNow[] {
  // Once the test is over they are all off, and what matters is which one sold.
  const results = ads.map(({ number, spent_minor: spent, contacts, stopped_on: off }) => ({ number, spent, contacts, stopped: end === null && off !== null }));
  return compareAds(results, placed, { most, limit }).map((ad, index) => ({ ...ad, angle: ads[index]?.angle as Angle }));
}

/** Every test with its figures, in the same order. `entries` and `orders` are all those of their products since the first one began. */
export function testedOf<T extends TestColumns>(tests: readonly T[], { checks, entries, orders, campaigns, own, today }: {
  checks: readonly Pick<Check, 'id' | 'name' | 'niche' | 'costs'>[]; entries: readonly TestEntry[]; orders: readonly TestOrder[]; campaigns: readonly CampaignColumns[]; own: Own | undefined; today: string;
}): Tested<T>[] {
  const month = entries.filter(({ day }) => day.slice(0, 7) === today.slice(0, 7));
  const { grown } = adsForTests(month, tests);
  return tests.map((test) => {
    const check = checks.find(({ id }) => id === test.product_id);
    const costs = check === undefined ? UNKNOWN : costsWith(check.costs, own);
    const figures = testFigures(test, { entries, orders, costs, today, tests });
    const most = mostPerOrder(costs);
    const went = outcome(test, figures, today);
    const result = check === undefined || (went !== 'won' && went !== 'lost') ? null
      : { test: test.id, product: check.id, niche: check.niche, price: test.price, outcome: went, reason: test.reason as Reason | null, finished_on: finishedOn(test, figures) };
    const used = campaigns.find(({ id }) => id === test.id)?.ads.filter((ad) => ad.used) ?? [];
    return { test, name: check?.name ?? '', figures, ads: used.length === 0 ? null : adsNow(test, used, figures, most), most, health: health(test, figures, most), phase: phase(test, figures, today), outcome: went, result, ownSpent: grown.get(test.product_id) ?? 0 };
  });
}

/**
 * The money of a month to test products: what is spent, what the running tests may still spend, what is left, and how many tests that
 * is. `grown` is what the winners spent with money of their own. Null for someone with no budget yet.
 */
export function budgetOf({ monthly_test_budget: monthly, max_loss_per_test: loss }: { monthly_test_budget: number | null; max_loss_per_test: number | null }, entries: readonly TestEntry[], tested: readonly Tested[], month: string) {
  if (monthly === null || loss === null) return null;
  const { tests: spent, grown } = adsForTests(entries.filter(({ day }) => day.startsWith(month)), tested.map(({ test }) => test));
  const held = heldByTests(tested);
  return {
    monthly, loss, spent, held, free: monthly - spent - held, grown: [...grown.values()].reduce((sum, ads) => sum + ads, 0),
    running: tested.filter(({ phase: now }) => now === 'running').length,
    tests: testsAvailable({ monthly, spentThisMonth: spent, unspentRunning: held, maxLossPerTest: loss }),
  };
}

export type Judge = (check: Check) => Verdict;
export interface Judging {
  judge: Judge; own: Own;
  /** What the app learned from the person that is about a product. */
  learnedOf: (check: Check) => Learned;
  /** What it would say if it had learned nothing. */
  without: Judge;
}

/** The answer for a product, with what is known today about it and about the person. `never` are the kinds they don't want to sell. */
export function judging({ own, lessons, results, never, today }: { own: Own; lessons: readonly Lesson[]; results: readonly Result[]; never: readonly string[]; today: string }): Judging {
  const learnedOf = ({ niche, costs: { price } }: Check) => learned(lessons, results, { niche, price });
  const say = (check: Check, points: number) => verdict({ ...check, today, ownAds: own.ads, learned: points, costs: costsWith(check.costs, own), unwanted: never.includes(check.niche) });
  return { own, learnedOf, judge: (check) => say(check, learnedOf(check).points), without: (check) => say(check, 0) };
}

/** A product of the radar, ready to answer about it. */
export const knownProduct = (check: Check, { judge, own }: Judging): KnownProduct =>
  ({ id: check.id, name: check.name, verdict: judge(check), costs: costsWith(check.costs, own), ownAds: own.ads, isAside: check.dismissed !== null });

/** The days an order has been in each place. */
export type OrderDays = { state: OrderState; placed_on: string; shipped_on: string | null; delivered_on: string | null; returned_on: string | null; cancelled_on: string | null };

/** The day it got to where it is. */
export const sinceDay = (order: OrderDays): string =>
  ({ placed: null, shipped: order.shipped_on, delivered: order.delivered_on, returned: order.returned_on, cancelled: order.cancelled_on })[order.state] ?? order.placed_on;

/** Longer than this on its way, and it has probably arrived or come back. */
export const EXPECTED_DAYS = 5;
export const isLate = (order: OrderDays, today: string) => order.state === 'shipped' && daysBetween(sinceDay(order), today) > EXPECTED_DAYS;
