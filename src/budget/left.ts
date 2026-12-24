import { testsAvailable } from '../../supabase/functions/_shared/budget.ts';
import type { Profile } from '../profile/useProfile.ts';

/** What is left this month to test products, and how many tests that is. Null for someone with no budget yet. */
export function budgetLeft({ monthly_test_budget: monthly, max_loss_per_test: loss }: Profile, spent: number) {
  if (monthly === null || loss === null) return null;
  // NOTE: no test is running until tests exist; what they hold is subtracted here then.
  return { monthly, loss, free: monthly - spent, tests: testsAvailable({ monthly, spentThisMonth: spent, unspentRunning: 0, maxLossPerTest: loss }) };
}
