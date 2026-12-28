import type { UseQueryResult } from '@tanstack/react-query';

import { type Fact, factOf, type Known, type QuestionKey } from '../../supabase/functions/_shared/ask/facts.ts';
import { knownProduct } from '../../supabase/functions/_shared/known.ts';
import { useBudget } from '../budget/useBudget.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { useChecks } from '../market/useChecks.ts';
import { useJudge } from '../market/useJudge.ts';
import { aroundMonth } from '../numbers/period.ts';
import { isLate } from '../orders/steps.ts';
import { useOpenOrders, useOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { useTested } from '../trials/useTested.ts';

/** What each answer comes from. The rest may be missing: with no connection, this device only has what it once showed. */
const NEEDS: Record<QuestionKey, readonly (keyof Known)[]> = {
  month: ['entries', 'orders'], sold: ['orders'], ads_per_order: ['entries', 'orders'], shipping: ['entries', 'orders'], best: ['entries', 'orders', 'names'],
  todo: ['late', 'tested', 'budget', 'products'], tests: ['tested'], budget: ['budget'], how: [],
  why: ['products'], change: ['products'], most_per_order: ['products'], costs_most: ['products'], test_now: ['tested'], when_stop: ['tested'], limit_left: ['tested'],
};

/** The answers, from the same data and rules as the screens. Undefined while what one comes from isn't read. `query` is the one to say why. */
export function useFacts(): { answer: (key: QuestionKey, about?: string) => Fact | undefined; nameOf: (product: string) => string | undefined; products: Known['products']; query: UseQueryResult } {
  const today = dayOf(new Date());
  const months = aroundMonth(today.slice(0, 7));
  const entries = useEntries(months);
  const orders = useOrders(months);
  const open = useOpenOrders();
  const checks = useChecks();
  const names = useProducts();
  const { tested, query: tests } = useTested();
  const budget = useBudget();
  const judging = useJudge();

  const read: { [Part in keyof Known]: Known[Part] | undefined } = {
    today, from: months.from, entries: entries.data, orders: orders.data, tested, budget,
    late: open.data?.filter((order) => isLate(order, today)).length,
    names: names.data && new Map(names.data.map(({ id, name }) => [id, name])),
    products: judging && checks.data?.map((check) => knownProduct(check, judging)),
  };
  const queries: UseQueryResult[] = [entries, orders, open, checks, names, tests];
  return {
    // What isn't read is never looked at: `NEEDS` says no first.
    answer: (key, about) => (NEEDS[key].every((part) => read[part] !== undefined) ? factOf(key, read as Known, about) : undefined),
    nameOf: (product) => names.data?.find(({ id }) => id === product)?.name,
    products: read.products ?? [],
    query: queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? entries,
  };
}
