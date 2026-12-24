import { aroundMonth } from '../../supabase/functions/_shared/days.ts';
import { budgetOf } from '../../supabase/functions/_shared/known.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { useProfile } from '../profile/useProfile.ts';
import { useTested } from '../trials/useTested.ts';

/** The money of this month to test products. Null for someone with no budget yet, undefined until everything is known. */
export function useBudget() {
  const month = dayOf(new Date()).slice(0, 7);
  const { data: profile } = useProfile();
  const { data: entries } = useEntries(aroundMonth(month));
  const { tested } = useTested();
  if (profile === undefined || entries === undefined || tested === undefined) return undefined;
  return budgetOf(profile, entries, tested, month);
}
