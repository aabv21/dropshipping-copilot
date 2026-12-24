import { testsAvailable } from '../../supabase/functions/_shared/budget.ts';
import { adsForTests, heldByTests } from '../../supabase/functions/_shared/outcome.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { aroundMonth } from '../numbers/period.ts';
import { useProfile } from '../profile/useProfile.ts';
import { useTested } from '../trials/useTested.ts';

/**
 * The money of this month to test products: what is spent, what the running tests may still spend, what is left, and how many tests that
 * is. `grown` is what the winners spent with money of their own. Null for someone with no budget yet, undefined until everything is known.
 */
export function useBudget() {
  const month = dayOf(new Date()).slice(0, 7);
  const { data: profile } = useProfile();
  const { data: entries } = useEntries(aroundMonth(month));
  const { tested } = useTested();
  if (profile === undefined || entries === undefined || tested === undefined) return undefined;
  const { monthly_test_budget: monthly, max_loss_per_test: loss } = profile;
  if (monthly === null || loss === null) return null;
  const { tests: spent, grown } = adsForTests(entries.filter(({ day }) => day.startsWith(month)), tested.map(({ test }) => test));
  const held = heldByTests(tested);
  return {
    monthly, loss, spent, held, free: monthly - spent - held, grown: [...grown.values()].reduce((sum, ads) => sum + ads, 0),
    running: tested.filter(({ phase }) => phase === 'running').length,
    tests: testsAvailable({ monthly, spentThisMonth: spent, unspentRunning: held, maxLossPerTest: loss }),
  };
}
