import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

export type TimeRow = Pick<Database['public']['Tables']['time_entries']['Row'], 'id' | 'product_id' | 'day' | 'minutes'>;

const TIME = ['time'];
const select = () => supabase.from('time_entries').select('id, product_id, day, minutes', { count: 'exact' });

/** The time worked from one day to another. */
export const useTime = ({ from, to }: Period) => useQuery({
  queryKey: [...TIME, from, to],
  queryFn: ({ signal }) => readAll<TimeRow>((first, last) => select().gte('day', from).lte('day', to).order('created_at').order('id').range(first, last).abortSignal(signal).throwOnError()),
});

async function insert(row: TimeRow): Promise<MessageKey | null> {
  const { error, status } = await supabase.from('time_entries').insert(row);
  if (error === null) return null;
  if (status === 0) return 'save.unsure';
  if (error.code !== '23505') return 'save.failed';
  // The first try did arrive. Only what it said tells whether there is anything left to do.
  const { data } = await select().eq('id', row.id);
  const saved = data?.[0];
  if (saved === undefined) return 'save.unsure';
  return saved.day === row.day && saved.minutes === row.minutes && saved.product_id === row.product_id ? null : 'time.already_saved';
}

/** Null when it was done. */
export function useWriteTime(): { add: (row: TimeRow) => Promise<MessageKey | null>; remove: (id: string) => Promise<MessageKey | null> } {
  const client = useQueryClient();
  // After a failure too: it may have been done. Never waited for: with no way out, reading again takes seconds to give up.
  const add = useCallback(async (row: TimeRow) => {
    if (isOffline()) return 'save.offline';
    const failure = await insert(row);
    void client.invalidateQueries({ queryKey: TIME });
    return failure;
  }, [client]);
  const remove = useCallback(async (id: string) => {
    const isDone = !isOffline() && (await supabase.from('time_entries').delete().eq('id', id)).error === null;
    void client.invalidateQueries({ queryKey: TIME });
    return isDone ? null : 'time.delete.failed';
  }, [client]);
  return { add, remove };
}
