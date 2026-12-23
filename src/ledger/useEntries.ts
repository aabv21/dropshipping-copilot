import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import type { Currency } from '../../supabase/functions/_shared/money.ts';
import { daysOf } from '../i18n/dates.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

type Functions = Database['public']['Functions'];
export type EntryArgs = Functions['add_entry']['Args'];
export type EntryRow = Omit<Database['public']['Tables']['ledger_entries']['Row'], 'user_id' | 'type' | 'currency'> & { type: EntryType; currency: Currency };

const KEY = ['entries'];
const COLUMNS = 'id, type, day, amount_minor, currency, rate, rate_day, rate_source, main_minor, product_id, order_id, note, reverses, replaces, created_at';
const PAGE = 1_000;

/** Every entry of a month, however many: a total made from part of them would be wrong without looking wrong. */
async function readMonth(month: string, signal: AbortSignal): Promise<EntryRow[]> {
  const { from, to } = daysOf(month);
  const rows: EntryRow[] = [];
  for (;;) {
    // The oldest first: what is written while this reads goes to the end, so no page repeats or skips a row.
    const { data, count } = await supabase.from('ledger_entries').select(COLUMNS, { count: 'exact' }).gte('day', from).lte('day', to)
      .order('created_at').order('id').range(rows.length, rows.length + PAGE - 1).abortSignal(signal).throwOnError();
    rows.push(...(data as EntryRow[]));
    if (rows.length >= (count ?? 0)) return rows;
    if (data.length === 0) throw new Error('the ledger could not be read whole');
  }
}

export const useEntries = (month: string) => useQuery({ queryKey: [...KEY, month], queryFn: ({ signal }) => readMonth(month, signal) });

const REFUSALS = new Map([
  ['already_saved', 'ledger.already_saved'],
  ['already_corrected', 'ledger.already_corrected'],
  ['no_rate', 'usd.none'],
  ['day_out_of_range', 'form.day.wrong'],
] as const);
type Refusal = typeof REFUSALS extends Map<unknown, infer Text> ? Text : never;
export type LedgerError = 'save.offline' | 'save.failed' | 'save.unsure' | Refusal;

/** Records an entry, corrects one, or cancels it when there is nothing to put in its place. Null when it was done. */
export function useWriteEntry(): (entry: EntryArgs | null, corrects?: string) => Promise<LedgerError | null> {
  const client = useQueryClient();
  return useCallback(async (entry, corrects) => {
    if (isOffline()) return 'save.offline';
    const { error, status } = corrects === undefined
      ? await supabase.rpc('add_entry', entry as EntryArgs)
      : await supabase.rpc('correct_entry', { ...entry, p_entry_id: corrects });
    // After a failure too: it may have been saved here, or changed on another device.
    void client.invalidateQueries({ queryKey: KEY });
    if (error === null) return null;
    // Status 0 is a request that never got an answer.
    if (status === 0) return 'save.unsure';
    return (REFUSALS as ReadonlyMap<string, Refusal>).get(error.message) ?? 'save.failed';
  }, [client]);
}
