import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { OrderState, Period } from '../../supabase/functions/_shared/kpis.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import { moveDay } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAgain } from '../lib/readAgain.ts';
import { supabase } from '../lib/supabase.ts';

export type OrderArgs = Database['public']['Functions']['save_order']['Args'];
export type OrderRow = Omit<Database['public']['Tables']['orders']['Row'], 'user_id' | 'state' | 'created_at' | 'updated_at' | 'told_minor' | 'told_product' | 'told_order'> & { state: OrderState };

/** Where every list of orders is kept. */
export const ORDERS = ['orders'];
const COLUMNS = 'id, product_id, units, amount_minor, state, placed_on, shipped_on, delivered_on, returned_on, cancelled_on, note, campaign_id, ad_number, shop_number, supplier_number';

const select = () => supabase.from('orders').select(COLUMNS, { count: 'exact' });

/** The orders that haven't arrived, come back or been cancelled, from any month. */
export const useOpenOrders = () => useQuery({
  queryKey: [...ORDERS, 'open'],
  queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().in('state', ['placed', 'shipped']).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** Every order that was placed or that ended from one day to another. */
export function useOrders({ from, to }: Period) {
  const touches = ['placed_on', 'delivered_on', 'returned_on', 'cancelled_on'].map((day) => `and(${day}.gte.${from},${day}.lte.${to})`).join(',');
  return useQuery({
    queryKey: [...ORDERS, from, to],
    queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().or(touches).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
  });
}

/** Every order of some products placed since a day. */
export const useOrdersOf = (products: readonly string[], from: string) => useQuery({
  queryKey: [...ORDERS, 'of', from, ...products],
  enabled: products.length > 0,
  queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().in('product_id', products).gte('placed_on', from).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** One order, for a link to it from anywhere. */
export const useOrder = (id: string, wanted: boolean) => useQuery({
  queryKey: [...ORDERS, 'one', id],
  enabled: wanted,
  queryFn: async ({ signal }) => (await readAll<OrderRow>(() => select().eq('id', id).abortSignal(signal).throwOnError()))[0] ?? null,
});

/** Another shop of the same person begins its numbers again. */
const SAME_SALE_DAYS = 30;

/** Every product of the order of a shop that this one is a part of, itself included. */
export const useParts = ({ shop_number: number, placed_on: day }: OrderRow) => useQuery({
  queryKey: [...ORDERS, 'parts', number, day],
  enabled: number !== null,
  queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().eq('shop_number', number ?? '').gte('placed_on', moveDay(day, -SAME_SALE_DAYS)).lte('placed_on', moveDay(day, SAME_SALE_DAYS))
    .order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** Both are harmless to repeat. When it was done they wait a little for the lists, so an order is rarely in two states on screen. */
export function useWriteOrder() {
  const client = useQueryClient();
  return useMemo(() => {
    const finish = async (result: Parameters<typeof failureOf>[0]): Promise<MessageKey | null> => {
      const failure = failureOf(result);
      // After a failure too: it may have been done.
      const lists = readAgain(client, ORDERS, ENTRIES);
      if (failure === null) await lists;
      return failure;
    };
    return {
      save: async (order: OrderArgs) => (isOffline() ? 'save.offline' : finish(await supabase.rpc('save_order', order))),
      /** `from` is where the person sees it. If it is somewhere else by now, it stays there. */
      move: async (id: string, from: OrderState, state: OrderState, day: string) => (isOffline() ? 'save.offline' : finish(await supabase.rpc('set_order_state', { p_order_id: id, p_from: from, p_state: state, p_day: day }))),
    };
  }, [client]);
}
