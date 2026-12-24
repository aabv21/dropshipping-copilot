import { useQuery } from '@tanstack/react-query';

import { type Rate, rateFor } from '../../supabase/functions/_shared/rates.ts';
import { supabase } from '../lib/supabase.ts';

/** The official rate that counts on a day. Null when there is no recent one; undefined while it is being asked for. */
export function useRate(day: string, wanted = true): Rate | null | undefined {
  const query = useQuery({
    queryKey: ['rate', day],
    enabled: wanted,
    // The person is waiting for it, and there is a way on without it.
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await supabase.from('exchange_rates').select('day, rate').eq('base', 'USD').eq('quote', 'COP').lte('day', day)
        .order('day', { ascending: false }).limit(1).abortSignal(signal).throwOnError();
      return data;
    },
  });
  if (query.isPending && query.fetchStatus !== 'paused') return undefined;
  return rateFor(day, query.data ?? []);
}
