import { ofTest } from '../../supabase/functions/_shared/outcome.ts';
import { useOrdersOf } from '../orders/useOrders.ts';
import { useTests } from './useTests.ts';

/**
 * What tells the orders and the entries of one test from the rest of its product. `queries` are those it still needs, or that failed. With
 * no test, or one that isn't of that product, there is nothing to tell apart.
 */
export function useOfTest(id: string | null, product: string | null) {
  const tests = useTests();
  const test = id === null ? undefined : tests.data?.find((one) => one.id === id && one.product_id === product);
  const orders = useOrdersOf(test === undefined ? [] : [test.product_id], test?.started_on ?? '');
  return { test, of: test === undefined || orders.data === undefined ? undefined : ofTest(test, orders.data, tests.data), queries: id === null ? [] : test === undefined ? [tests] : [tests, orders] };
}
