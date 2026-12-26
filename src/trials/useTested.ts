import type { UseQueryResult } from '@tanstack/react-query';

import { type Tested as TestedOf, testedOf } from '../../supabase/functions/_shared/known.ts';
import { useCampaigns } from '../campaigns/useCampaign.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntriesOf, usePending } from '../ledger/useEntries.ts';
import { useChecks } from '../market/useChecks.ts';
import { useOwnFigures } from '../market/useOwnFigures.ts';
import { useOrdersOf } from '../orders/useOrders.ts';
import { type TestRow, useTests } from './useTests.ts';

export type Tested = TestedOf<TestRow>;

/** Where a test is seen, or one of its parts. One that stopped says which it is: the product may have a newer one. */
export const pageOf = ({ id, product_id, stopped_on }: TestRow, part?: 'results') => `/radar/${product_id}${part === undefined ? '' : `/${part}`}${stopped_on === null ? '' : `?test=${id}`}`;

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
  const pending = usePending();
  const orders = useOrdersOf(products, from);
  const campaigns = useCampaigns();

  // With no test nothing else is needed, and nothing else can fail.
  const queries: UseQueryResult[] = products.length > 0 ? [tests, checks, entries, pending, orders, campaigns] : [tests];
  const query = queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? tests;
  const isRead = queries.every(({ data }) => data !== undefined) && (own !== undefined || products.length === 0);
  return {
    query,
    tested: isRead ? testedOf(rows, { checks: checks.data ?? [], entries: [...entries.data ?? [], ...pending.data ?? []], orders: orders.data ?? [], campaigns: campaigns.data ?? [], own, today }) : undefined,
  };
}
