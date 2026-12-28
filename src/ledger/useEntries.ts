import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import type { Currency } from '../../supabase/functions/_shared/money.ts';
import { pendingEntries, type TestEntry } from '../../supabase/functions/_shared/outcome.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { failureOf } from './failure.ts';

export type EntryArgs = Database['public']['Functions']['add_entry']['Args'];
export type EntryRow = Omit<Database['public']['Tables']['ledger_entries']['Row'], 'user_id' | 'type' | 'currency'> & { type: EntryType; currency: Currency };

/** Where every list of entries is kept. An order changes them too. */
export const ENTRIES = ['entries'];
const COLUMNS = 'id, type, day, amount_minor, currency, rate, rate_day, rate_source, main_minor, product_id, order_id, note, reverses, replaces, created_at';

const select = () => supabase.from('ledger_entries').select(COLUMNS, { count: 'exact' });

/** Every entry from one day to another. */
export const useEntries = ({ from, to }: Period) => useQuery({
  queryKey: [...ENTRIES, from, to],
  queryFn: ({ signal }) => readAll<EntryRow>((first, last) => select().gte('day', from).lte('day', to).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** Every entry of some orders, whichever month it is in. */
export const useOrderEntries = (orderIds: readonly string[]) => useQuery({
  queryKey: [...ENTRIES, 'order', ...orderIds],
  enabled: orderIds.length > 0,
  queryFn: ({ signal }) => readAll<EntryRow>((first, last) => select().in('order_id', orderIds).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** Every entry of some products since a day. */
export const useEntriesOf = (products: readonly string[], from: string) => useQuery({
  queryKey: [...ENTRIES, 'of', from, ...products],
  enabled: products.length > 0,
  queryFn: ({ signal }) => readAll<EntryRow>((first, last) => select().in('product_id', products).gte('day', from).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** What Meta says was spent and isn't here yet. It is read again with the entries: what is written of a day takes its place. */
export const usePending = () => useQuery({
  queryKey: [...ENTRIES, 'pending'],
  queryFn: async ({ signal }): Promise<TestEntry[]> => pendingEntries((await supabase.rpc('meta_pending', undefined, { get: true }).abortSignal(signal).throwOnError()).data),
});

/** Records an entry, corrects one, or cancels it when there is nothing to put in its place. Null when it was done. */
export function useWriteEntry(): (entry: EntryArgs | null, corrects?: string) => Promise<MessageKey | null> {
  const client = useQueryClient();
  return useCallback(async (entry, corrects) => {
    if (isOffline()) return 'save.offline';
    const result = corrects === undefined
      ? await supabase.rpc('add_entry', entry as EntryArgs)
      : await supabase.rpc('correct_entry', { ...entry, p_entry_id: corrects });
    // After a failure too: it may have been saved here, or changed on another device.
    void client.invalidateQueries({ queryKey: ENTRIES });
    return failureOf(result);
  }, [client]);
}
