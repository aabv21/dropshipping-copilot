/** Amounts in minor units of one currency. `unspentRunning` is what the tests under way may still spend. */
export type BudgetInput = { monthly: number; spentThisMonth: number; unspentRunning: number; maxLossPerTest: number };

/** How many more tests fit this month if every one of them loses all it may. */
export function testsAvailable({ monthly, spentThisMonth, unspentRunning, maxLossPerTest }: BudgetInput): number {
  if (maxLossPerTest <= 0) return 0;
  return Math.max(0, Math.floor((monthly - spentThisMonth - unspentRunning) / maxLossPerTest));
}

export function budgetBand(tests: number): 'none' | 'little' | 'more' {
  if (tests <= 0) return 'none';
  return tests <= 2 ? 'little' : 'more';
}

/** A starting point for someone who has no budget yet. */
export const SUGGESTED_USD = { monthly: 200, maxLossPerTest: 60 } as const;

/** The suggested budget in round pesos. */
export function suggestedBudget(copPerUsd: number): { monthly: number; maxLossPerTest: number } {
  const roundPesos = (usd: number) => Math.round((usd * copPerUsd) / 10_000) * 10_000;
  return { monthly: roundPesos(SUGGESTED_USD.monthly), maxLossPerTest: roundPesos(SUGGESTED_USD.maxLossPerTest) };
}
