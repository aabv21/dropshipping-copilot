import { useQuery } from '@tanstack/react-query';

import { suggestedBudget } from '../../supabase/functions/_shared/budget.ts';
import { rateFor } from '../../supabase/functions/_shared/rates.ts';
import { supabase } from '../lib/supabase.ts';

export type Suggestion = { day: string; monthly: number; maxLossPerTest: number };

/** A budget at the latest official rate. Null when there is no recent one; undefined while it is being asked for. */
export function useSuggestedBudget(): Suggestion | null | undefined {
  // The official rate is set for each day in Colombia. This format writes YYYY-MM-DD.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const query = useQuery({
    queryKey: ['rate', today],
    // The person is waiting for it, and there is a way on without it.
    retry: false,
    queryFn: async ({ signal }) => {
      const { data } = await supabase.from('exchange_rates').select('day, rate').eq('base', 'USD').eq('quote', 'COP').lte('day', today)
        .order('day', { ascending: false }).limit(1).abortSignal(signal).throwOnError();
      return data;
    },
  });
  if (query.isPending && query.fetchStatus !== 'paused') return undefined;
  const rate = rateFor(today, query.data ?? []);
  return rate === null ? null : { day: rate.day, ...suggestedBudget(rate.rate) };
}
