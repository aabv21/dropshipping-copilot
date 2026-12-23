import { suggestedBudget } from '../../supabase/functions/_shared/budget.ts';
import { useRate } from '../ledger/useRate.ts';

export type Suggestion = { day: string; monthly: number; maxLossPerTest: number };

/** A budget at the latest official rate. Null when there is no recent one; undefined while it is being asked for. */
export function useSuggestedBudget(): Suggestion | null | undefined {
  // The official rate is set for each day in Colombia. This format writes YYYY-MM-DD.
  const rate = useRate(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()));
  return rate === null || rate === undefined ? rate : { day: rate.day, ...suggestedBudget(rate.rate) };
}
