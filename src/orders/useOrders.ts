import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { daysOf } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAll } from '../lib/readAll.ts';
import { supabase } from '../lib/supabase.ts';

export type OrderArgs = Database['public']['Functions']['save_order']['Args'];
export type OrderRow = Omit<Database['public']['Tables']['orders']['Row'], 'user_id' | 'state' | 'created_at' | 'updated_at'> & { state: OrderState };

const ORDERS = ['orders'];
const COLUMNS = 'id, product_id, units, amount_minor, state, placed_on, shipped_on, delivered_on, returned_on, cancelled_on, note';

const select = () => supabase.from('orders').select(COLUMNS, { count: 'exact' });

/** The orders that haven't arrived, come back or been cancelled, from any month. */
export const useOpenOrders = () => useQuery({
  queryKey: [...ORDERS, 'open'],
  queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().in('state', ['placed', 'shipped']).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** Every order that was placed or that ended in a month. */
export function useOrders(month: string) {
  const { from, to } = daysOf(month);
  const touches = ['placed_on', 'delivered_on', 'returned_on', 'cancelled_on'].map((day) => `and(${day}.gte.${from},${day}.lte.${to})`).join(',');
  return useQuery({
    queryKey: [...ORDERS, month],
    queryFn: ({ signal }) => readAll<OrderRow>((first, last) => select().or(touches).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
  });
}

/** One order, for a link to it from anywhere. */
export const useOrder = (id: string, wanted: boolean) => useQuery({
  queryKey: [...ORDERS, 'one', id],
  enabled: wanted,
  queryFn: async ({ signal }) => (await readAll<OrderRow>(() => select().eq('id', id).abortSignal(signal).throwOnError()))[0] ?? null,
});

/** Both are harmless to repeat. They finish once the lists are up to date, so an order is never in two states on screen. */
export function useWriteOrder() {
  const client = useQueryClient();
  return useMemo(() => {
    const finish = async (result: Parameters<typeof failureOf>[0]): Promise<MessageKey | null> => {
      await Promise.all([ORDERS, ENTRIES].map((queryKey) => client.invalidateQueries({ queryKey })));
      return failureOf(result);
    };
    return {
      save: async (order: OrderArgs) => (isOffline() ? 'save.offline' : finish(await supabase.rpc('save_order', order))),
      move: async (id: string, state: OrderState, day: string) => (isOffline() ? 'save.offline' : finish(await supabase.rpc('set_order_state', { p_order_id: id, p_state: state, p_day: day }))),
    };
  }, [client]);
}
