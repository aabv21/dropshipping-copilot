import { expect, test } from 'vitest';

import { budgetBand, suggestedBudget, testsAvailable } from '../budget.ts';

const base = { monthly: 700_000, spentThisMonth: 0, unspentRunning: 0, maxLossPerTest: 210_000 };

test('the tests that fit are what is left, divided by the loss allowed per test', () => {
  expect(testsAvailable(base)).toBe(3);
  expect(testsAvailable({ ...base, spentThisMonth: 100_000, unspentRunning: 150_000 })).toBe(2);
  expect(testsAvailable({ ...base, maxLossPerTest: 700_000 })).toBe(1);
});

test('money already spent or set aside never gives a negative count', () => {
  expect(testsAvailable({ ...base, spentThisMonth: 650_000, unspentRunning: 100_000 })).toBe(0);
  expect(testsAvailable({ ...base, spentThisMonth: 900_000 })).toBe(0);
});

test('without a loss limit no test fits, instead of endless ones', () => {
  expect(testsAvailable({ ...base, maxLossPerTest: 0 })).toBe(0);
});

test('two tests or fewer is a small budget', () => {
  expect([0, 1, 2, 3, 40].map(budgetBand)).toEqual(['none', 'little', 'little', 'more', 'more']);
});

test('the suggestion is 200 and 60 dollars, rounded to 10,000 pesos', () => {
  expect(suggestedBudget(3472.7)).toEqual({ monthly: 690_000, maxLossPerTest: 210_000 });
});
