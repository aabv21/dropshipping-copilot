import type { UseQueryResult } from '@tanstack/react-query';

import type { Costs } from '../../supabase/functions/_shared/decision/verdict.ts';
import { adsForTests, health, mostPerOrder, outcome, phase, type TestFigures, testFigures } from '../../supabase/functions/_shared/outcome.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntriesOf } from '../ledger/useEntries.ts';
import { useChecks } from '../market/useChecks.ts';
import { useOwnFigures } from '../market/useOwnFigures.ts';
import { useOrdersOf } from '../orders/useOrders.ts';
import { type TestRow, useTests } from './useTests.ts';

/** A test and all that is known of it today. */
export interface Tested {
  test: TestRow; name: string; figures: TestFigures;
  /** What each order may cost in ads. Null while the numbers of the product are missing. */
  most: number | null;
  health: ReturnType<typeof health>; phase: ReturnType<typeof phase>; outcome: ReturnType<typeof outcome>;
  /** What the product has spent this month with money of its own. */
  ownSpent: number;
}

/** From the one that needs an answer first to the one that only needs time. */
const URGENT = ['limit', 'bad', 'unwritten', 'unknown', 'early', 'good'];
const placeOf = ({ phase, health }: Tested) => (phase === 'running' ? URGENT.indexOf(health) : URGENT.length);
/** The tests that aren't over, the most urgent first. */
export const underWay = (tested: readonly Tested[]) => tested.filter(({ phase }) => phase !== 'finished').sort((a, b) => placeOf(a) - placeOf(b));

/** Where a test is seen. One that stopped says which it is: the product may have a newer one. */
export const pageOf = ({ id, product_id, stopped_on }: TestRow) => `/radar/${product_id}${stopped_on === null ? '' : `?test=${id}`}`;

const UNKNOWN: Costs = { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true };

/**
 * Every test with its figures, the newest first. Undefined until everything they come from was read: half of it would be a wrong answer.
 * `query` is the one to say why, or how old they are.
 */
export function useTested(): { tested: Tested[] | undefined; query: UseQueryResult } {
  const today = dayOf(new Date());
  const tests = useTests();
  const checks = useChecks();
  const own = useOwnFigures();
  const rows = tests.data ?? [];
  // NOTE: reads all that was ever recorded of each product tested. With hundreds of them, the finished ones would need their own page.
  const products = [...new Set(rows.map(({ product_id }) => product_id))].sort();
  const from = rows.reduce((first, { started_on }) => (started_on < first ? started_on : first), today);
  const entries = useEntriesOf(products, from);
  const orders = useOrdersOf(products, from);

  // With no test nothing else is needed, and nothing else can fail.
  const queries: UseQueryResult[] = products.length > 0 ? [tests, checks, entries, orders] : [tests];
  const query = queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? tests;
  const isRead = queries.every(({ data }) => data !== undefined) && (own !== undefined || products.length === 0);
  return {
    query,
    tested: isRead ? rows.map((test) => {
      const check = checks.data?.find(({ id }) => id === test.product_id);
      // What really happens with their orders takes the place of what they supposed.
      const costs = check === undefined ? UNKNOWN : { ...check.costs, arrives: own?.arrives ?? check.costs.arrives };
      const figures = testFigures(test, { entries: entries.data ?? [], orders: orders.data ?? [], costs, today, tests: rows });
      const most = mostPerOrder(costs);
      const month = (entries.data ?? []).filter(({ day }) => day.slice(0, 7) === today.slice(0, 7));
      return { test, name: check?.name ?? '', figures, most, health: health(test, figures, most), phase: phase(test, figures, today), outcome: outcome(test, figures, today), ownSpent: adsForTests(month, rows).grown.get(test.product_id) ?? 0 };
    }) : undefined,
  };
}
