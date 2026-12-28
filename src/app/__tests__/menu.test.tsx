import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BRUSH, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, open } from '../../test/screen.tsx';
import { fakeServer, orderRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const inside = async (name: string) => within(await screen.findByRole('navigation', { name }));

test('from anywhere, the menu says how many orders wait for an answer', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/radar');
  expect(await (await inside('Secciones')).findByRole('link', { name: 'Cuentas 4 por confirmar' })).toHaveAttribute('href', '/ledger');
});

test('inside Money, its Orders part says it too', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/ledger');
  expect(await (await inside('Cuentas')).findByRole('link', { name: 'Pedidos 4 por confirmar' })).toHaveAttribute('href', '/ledger/orders');
});

test('orders that left a few days ago are not counted', async () => {
  const server = fakeServer(profile);
  server.products = [BRUSH];
  server.orders = [orderRow({ state: 'shipped', placed_on: '2026-12-20', shipped_on: '2026-12-21', note: 'Guía 7' })];
  open('/ledger/orders');
  expect(await screen.findByText(/Guía 7/)).toBeVisible();
  expect((await inside('Secciones')).getByRole('link', { name: 'Cuentas' })).toBeVisible();
  expect((await inside('Cuentas')).getByRole('link', { name: 'Pedidos' })).toBeVisible();
});
