import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { Database } from '../lib/database.types.ts';
import { supabase } from '../lib/supabase.ts';

export type NoticeRow = Omit<Database['public']['Tables']['notices']['Row'], 'user_id' | 'pushed_at'>;

const KEY = ['notices'];

/** What the person was told in the last 60 days, the newest first. Asking is what makes the database look for something new to tell. */
export const useNotices = () => useQuery({
  queryKey: KEY,
  // What was just written in the accounts may be the reason for one.
  refetchOnMount: 'always',
  queryFn: async ({ signal }): Promise<NoticeRow[]> => (await supabase.rpc('read_notices').abortSignal(signal).throwOnError()).data,
});

/** Says that they were seen, up to the last one that was on screen. If it can't be said now, they are new again next time. */
export function useSeen() {
  const client = useQueryClient();
  return useCallback(async (last: string) => {
    const seen_at = new Date().toISOString();
    const { error } = await supabase.from('notices').update({ seen_at }).is('seen_at', null).lte('created_at', last);
    if (error !== null) return;
    await client.cancelQueries({ queryKey: KEY });
    client.setQueryData<NoticeRow[]>(KEY, (now) => now?.map((one) => (one.seen_at === null && one.created_at <= last ? { ...one, seen_at } : one)));
  }, [client]);
}
