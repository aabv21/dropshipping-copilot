import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider.tsx';
import type { Profile } from '../../profile/useProfile.ts';
import { profile } from '../../test/profile.ts';
import { HomeScreen } from '../HomeScreen.tsx';

function show(saved: Profile | null) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  if (saved !== null) client.setQueryData(['profile'], saved);
  render(<QueryClientProvider client={client}><I18nProvider><MemoryRouter><HomeScreen /></MemoryRouter></I18nProvider></QueryClientProvider>);
}

beforeEach(() => {
  localStorage.setItem('locale', 'es');
});
afterEach(() => {
  onlineManager.setOnline(true);
});

test('says how many tests the budget allows, and with which amounts', () => {
  show(profile);
  expect(screen.getByText('3 pruebas')).toBeVisible();
  expect(screen.getByText(/690\.000 al mes.*210\.000/)).toBeVisible();
});

test('one test is written in the singular', () => {
  show({ ...profile, monthly_test_budget: 210_000 });
  expect(screen.getByText('1 prueba')).toBeVisible();
});

test('without a budget it asks for one instead of showing a figure', () => {
  show({ ...profile, monthly_test_budget: null, max_loss_per_test: null });
  expect(screen.getByRole('link', { name: 'Poner presupuesto' })).toBeVisible();
  expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
});

test('the first time with no connection, it says so instead of waiting forever', () => {
  onlineManager.setOnline(false);
  show(null);
  expect(screen.getByRole('status')).toHaveTextContent('Sin conexión');
});
