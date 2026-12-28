import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import type { ShopLine } from '../../supabase/functions/_shared/shop/order.ts';
import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAgain } from '../lib/readAgain.ts';
import { supabase } from '../lib/supabase.ts';
import { ORDERS } from '../orders/useOrders.ts';
import { SHOP } from './useShop.ts';

type Tables = Database['public']['Tables'];
/** What the shop said of an order. `waits` is what keeps it out of the accounts. */
export type SaleRow = Pick<Tables['shop_orders']['Row'], 'shop_order' | 'number' | 'name' | 'day' | 'currency' | 'like_order'>
  & { state: OrderState; waits: 'product' | 'same' | 'currency' | null; lines: ShopLine[] };
export type ShopProductRow = Omit<Tables['shop_products']['Row'], 'user_id'>;
export type NumberRow = Database['public']['Functions']['shop_row']['Returns'][number];

const COLUMNS = 'shop_order, number, name, day, currency, state, waits, like_order, lines';

/** The sales that the shop told and aren't in the accounts, by their number. */
export const useWaiting = () => useQuery({
  queryKey: [...SHOP, 'waiting'],
  queryFn: ({ signal }) => readAll<SaleRow>((first, last) => supabase.from('shop_orders').select(COLUMNS, { count: 'exact' }).not('waits', 'is', null).order('number').order('shop_order').range(first, last).abortSignal(signal).throwOnError()),
});

/** What each product of the shop is here. */
export const useShopProducts = (wanted: boolean) => useQuery({
  queryKey: [...SHOP, 'products'],
  enabled: wanted,
  queryFn: ({ signal }) => readAll<ShopProductRow>((first, last) => supabase.from('shop_products').select('shop_product, title, product_id', { count: 'exact' }).order('shop_product').range(first, last).abortSignal(signal).throwOnError()),
});

/** The numbers of the shop, one after another, and what is known of each. Empty with no shop. */
export const useShopNumbers = () => useQuery({
  queryKey: [...SHOP, 'numbers'],
  queryFn: async ({ signal }): Promise<NumberRow[]> => (await supabase.rpc('shop_row').abortSignal(signal).throwOnError()).data,
});

/** The sales that aren't in the accounts because of something that only the person can do. */
export function useShopNeeds() {
  const sales = useWaiting();
  const numbers = useShopNumbers();
  return {
    waiting: (sales.data ?? []).filter(({ waits }) => waits !== 'currency'),
    missing: (numbers.data ?? []).filter(({ state }) => state === 'missing'),
    isKnown: sales.data !== undefined && numbers.data !== undefined,
    /** The one to say something about, if any can't be read. */
    query: numbers.isError ? numbers : sales,
  };
}

/** How many orders the shop told since a day, also the ones that wait. */
export const useReceived = (from: string) => useQuery({
  queryKey: [...SHOP, 'received', from],
  queryFn: async ({ signal }) => (await supabase.from('shop_orders').select('*', { count: 'exact', head: true }).gte('day', from).abortSignal(signal).throwOnError()).count ?? 0,
});

export interface ProductAsk { product: string; title: string; sales: SaleRow[]; minor: number; /** Sales that also have another product to say. */ others: number }

/** One question for each product that nobody has said, whatever the number of sales. */
export function productAsks(sales: readonly SaleRow[], products: readonly ShopProductRow[]): ProductAsk[] {
  const unknown = new Map(products.filter(({ product_id: known }) => known === null).map(({ shop_product: product, title }) => [product, title]));
  const asks = new Map<string, ProductAsk>();
  for (const sale of sales) {
    const asked = sale.waits === 'product' ? sale.lines.filter(({ product }) => unknown.has(product)) : [];
    for (const { product, title, amount } of asked) {
      const before = asks.get(product) ?? { product, title: unknown.get(product) ?? title, sales: [], minor: 0, others: 0 };
      asks.set(product, { ...before, sales: [...before.sales, sale], minor: before.minor + amount, others: before.others + (asked.length > 1 ? 1 : 0) });
    }
  }
  return [...asks.values()];
}

/** The answers that only the person has. Each one may let sales in, so every list is read again. */
export function useAnswer() {
  const client = useQueryClient();
  return useMemo(() => {
    const answer = async <T>(ask: () => PromiseLike<{ data: T; error: { message: string } | null; status: number }>): Promise<{ failure: MessageKey } | { failure: null; data: T }> => {
      if (isOffline()) return { failure: 'save.offline' };
      const result = await ask();
      const failure = failureOf(result);
      // After a failure too: it may have been answered on another device.
      const lists = readAgain(client, SHOP, ORDERS, ENTRIES);
      if (failure !== null) return { failure };
      await lists;
      return { failure, data: result.data };
    };
    return {
      /** Says how many sales it let in. */
      tellProduct: (shopProduct: string, product: string) => answer(() => supabase.rpc('tell_product', { p_shop_product: shopProduct, p_product: product })),
      tellSame: async (shopOrder: string, isSame: boolean) => (await answer(() => supabase.rpc('tell_same', { p_shop_order: shopOrder, p_is_same: isSame }))).failure,
      notSales: async (numbers: number[]) => (await answer(() => supabase.rpc('not_sales', { p_numbers: numbers }))).failure,
    };
  }, [client]);
}
