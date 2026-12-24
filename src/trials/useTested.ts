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

  const queries: UseQueryResult[] = [tests, checks, ...(products.length > 0 ? [entries, orders] : [])];
  const query = queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? tests;
  const isRead = queries.every(({ data }) => data !== undefined) && own !== undefined;
  return {
    query,
    tested: isRead ? rows.map((test) => {
      const check = checks.data?.find(({ id }) => id === test.product_id);
      // What really happens with their orders takes the place of what they supposed.
      const costs = check === undefined ? UNKNOWN : { ...check.costs, arrives: own.arrives ?? check.costs.arrives };
      const figures = testFigures(test, { entries: entries.data ?? [], orders: orders.data ?? [], costs, tests: rows });
      const most = mostPerOrder(costs);
      const month = (entries.data ?? []).filter(({ day }) => day.slice(0, 7) === today.slice(0, 7));
      return { test, name: check?.name ?? '', figures, most, health: health(test, figures, most), phase: phase(test, figures, today), outcome: outcome(test, figures, today), ownSpent: adsForTests(month, rows).grown.get(test.product_id) ?? 0 };
    }) : undefined,
  };
}
