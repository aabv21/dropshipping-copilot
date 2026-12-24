import { onlineManager } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Profile } from '../../profile/useProfile.ts';
import { BRUSH, CABLES, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, fakeServer, orderRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function home(saved: Profile = profile) {
  const server = fakeServer(saved);
  server.products = [BRUSH, CABLES];
  return server;
}
/** The amount beside a name of the legend. */
const part = (scope: { getByText: typeof screen.getByText }, name: string) => plain(scope.getByText(name, { selector: 'dt' }).nextElementSibling?.textContent);
const row = (scope: { getByRole: typeof screen.getByRole }, name: string | RegExp) => plain(scope.getByRole('rowheader', { name }).nextElementSibling?.textContent);

test('with sales, it says first what was left, and where the rest went', async () => {
  Object.assign(home(), december());
  open('/');
  const kept = await card('En diciembre te quedaron');
  expect(kept.text()).toContain('$ 313.000');
  expect(kept.text()).toContain('de $ 1.798.000 que entraron por 20 pedidos entregados');
  expect(part(kept, 'Producto')).toBe('$ 560.000');
  expect(part(kept, 'Envíos y devoluciones')).toBe('$ 387.000');
  expect(part(kept, 'Comisiones')).toBe('$ 72.000');
  expect(part(kept, 'Publicidad')).toBe('$ 466.000');
  expect(part(kept, 'Te quedó')).toBe('$ 313.000');
  expect(kept.queryByText('Otros gastos')).not.toBeInTheDocument();
  expect(kept.text()).toContain('Cada marca son $ 200.000.');
  expect(kept.text()).toMatch(/Dinero pendiente de 6 pedidos.*\$ 539\.400/);
});

test('the four figures say what they mean', async () => {
  Object.assign(home(), december());
  open('/');
  const figures = await card('En pocas palabras');
  expect(figures.text()).toMatch(/Margen neto17,4 ?%De cada \$ 100 que entran, te quedan 17\./);
  expect(figures.text()).toMatch(/Publicidad por pedido\$ 14\.121Pierdes dinero si pasa de \$ 28\.852\./);
  expect(figures.text()).toMatch(/Pedidos entregados74 ?%Llegaron 20 de 27\. Volvieron 7\./);
});

test('what needs an answer comes with its button', async () => {
  Object.assign(home(), december());
  open('/');
  const now = await card('Qué hacer ahora');
  expect(now.getByText('Confirma 4 pedidos')).toBeVisible();
  await userEvent.click(now.getByRole('link', { name: 'Revisar pedidos' }));
  expect(await screen.findByRole('heading', { name: '¿Qué pasó con estos 4?' })).toBeVisible();
});

test('a month under way is compared with the same days of the one before', async () => {
  const server = home();
  Object.assign(server, december());
  server.entries.push(entryRow({ type: 'other_income', day: '2026-11-10', amount_minor: 192_000 }), entryRow({ type: 'tool', day: '2026-11-28', amount_minor: 50_000 }));
  open('/');
  expect((await card('En diciembre te quedaron')).text()).toContain('$ 121.000 más que a esta altura de noviembre');
  await userEvent.selectOptions(screen.getByLabelText('Período'), 'Noviembre');
  const november = await card('En noviembre te quedaron');
  expect(november.text()).toContain('$ 142.000');
  expect(november.text()).toContain('En octubre no registraste nada, así que no hay con qué comparar.');
  // The rest is about today, not about November.
  expect(screen.queryByRole('heading', { name: 'Qué hacer ahora' })).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Presupuesto de pruebas' })).not.toBeInTheDocument();
  expect(november.text()).not.toContain('pendiente');
});

test('a loss is said and drawn as a loss', async () => {
  const server = home();
  server.orders = [orderRow({ state: 'delivered', delivered_on: '2026-12-20', placed_on: '2026-12-15' })];
  server.entries = [entryRow({ type: 'sale', day: '2026-12-20', amount_minor: 100_000 }), entryRow({ day: '2026-12-20', amount_minor: 150_000 }), entryRow({ type: 'tool', day: '2026-12-20', amount_minor: 50_000 })];
  open('/');
  const lost = await card('En diciembre perdiste');
  expect(lost.text()).toContain('Entraron $ 100.000 y salieron $ 200.000.');
  expect(part(lost, 'Otros gastos')).toBe('$ 50.000');
  expect(part(lost, 'Perdiste')).toBe('$ 100.000');
  // Gray, as every loss: the strong color is only for what the person keeps.
  expect(lost.getByText('Perdiste', { selector: 'dt' }).querySelector('[data-part]')).toHaveAttribute('data-part', 'lost');
  expect(document.querySelector('.tape [data-part=kept]')).toBeNull();
  expect(document.querySelector('.loss')).toHaveStyle({ marginInlineStart: '50%' });
  expect((await card('En pocas palabras')).text()).toContain('Por cada $ 100 que entran, pierdes 100.');
});

test('with money put in and nothing delivered, it says that nobody can know yet', async () => {
  const server = home();
  server.entries = [entryRow({ amount_minor: 124_000 })];
  server.orders = [orderRow(), orderRow(), orderRow({ state: 'shipped', shipped_on: '2026-12-23' })];
  open('/');
  const first = await card('Has puesto');
  expect(first.text()).toContain('$ 124.000');
  expect(first.text()).toContain('Hay 3 pedidos por llegar y ninguno entregado, así que todavía no se puede decir si ganaste o perdiste.');
  const missing = await card('Qué falta para medir');
  expect(missing.text()).toContain('Margen netoLa primera venta entregada.');
  expect(missing.text()).toContain('Pedidos entregados20 pedidos terminados. Con menos, el porcentaje es pura suerte.');
  expect(missing.text()).not.toContain('%');
});

test('an order that came back, with no money written, draws nothing', async () => {
  home().orders = [orderRow({ state: 'returned', placed_on: '2026-12-10', shipped_on: '2026-12-11', returned_on: '2026-12-15' })];
  open('/');
  expect((await card('En diciembre te quedaron')).text()).not.toContain('Cada marca');
});

test('the budget subtracts what ads have spent this month', async () => {
  Object.assign(home(), december());
  open('/');
  const budget = await card('Presupuesto de pruebas');
  expect(row(budget, 'Presupuesto del mes')).toBe('$ 690.000');
  expect(row(budget, 'Ya gastado en publicidad')).toBe('-$ 466.000');
  expect(row(budget, 'Libre')).toBe('$ 224.000');
  expect(budget.getByText('1 prueba')).toBeVisible();
});

test('a budget already passed says by how much', async () => {
  home().entries = [entryRow({ amount_minor: 700_000 })];
  open('/');
  const budget = await card('Presupuesto de pruebas');
  expect(budget.getByText('Este mes no alcanza para otra prueba completa.')).toBeVisible();
  expect(row(budget, 'Te pasaste por')).toBe('$ 10.000');
});

test('the first time, it says where to start and how many tests the budget allows', async () => {
  home();
  open('/');
  expect(await screen.findByRole('heading', { name: 'Empieza por un producto' })).toBeVisible();
  expect(screen.getByText('3 pruebas')).toBeVisible();
  expect(screen.getByText(/690\.000 al mes.*210\.000/)).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Ganancia por semana' })).not.toBeInTheDocument();
});

test('without a budget it asks for one instead of showing a figure', async () => {
  home({ ...profile, monthly_test_budget: null, max_loss_per_test: null });
  open('/');
  expect(await screen.findByRole('link', { name: 'Poner presupuesto' })).toBeVisible();
  expect(within(screen.getByRole('main')).queryByText(/\$/)).not.toBeInTheDocument();
});

test('a month with nothing in it, after others that had, says so', async () => {
  home().entries = [entryRow({ type: 'other_income', day: '2026-11-10', amount_minor: 192_000 })];
  open('/');
  expect(await screen.findByText('No hay nada registrado en diciembre.')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Empieza por un producto' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Ganancia por semana' })).toBeVisible();
});
