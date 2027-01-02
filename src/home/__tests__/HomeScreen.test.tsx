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

test('what came in with no order is not said to come from the orders', async () => {
  const server = Object.assign(home(), december());
  server.entries.push(entryRow({ type: 'other_income', amount_minor: 100_000, day: '2026-12-20' }));
  open('/');
  const kept = await card('En diciembre te quedaron');
  expect(kept.text()).toContain('de $ 1.898.000 que entraron.');
  expect(kept.text()).not.toContain('pedidos entregados');
});

test('what arrived with no cost of its product says that less was left, and where to write it', async () => {
  const server = Object.assign(home(), december());
  server.entries = server.entries.filter(({ type }) => type !== 'product_cost');
  open('/');
  const kept = await card('En diciembre te quedaron');
  expect(kept.text()).toContain('Aquí falta lo que te costó el producto de 20 pedidos que llegaron: el resultado real es menor.');
  expect(kept.getByRole('link', { name: 'Ver los pedidos' })).toHaveAttribute('href', '/ledger/orders?show=done');
});

test('with the cost of each product written, nothing is missing', async () => {
  Object.assign(home(), december());
  open('/');
  expect((await card('En diciembre te quedaron')).text()).not.toContain('Aquí falta');
});

test('each question has its answer, and what it means', async () => {
  const server = home();
  Object.assign(server, december(), { time: [{ id: 't-1', day: '2026-12-05', minutes: 600, product_id: null }] });
  open('/');
  expect((await card('En diciembre te quedaron')).text()).toContain('De cada $ 100 que entran, te quedan 17.');
  expect((await card('¿La publicidad se paga sola?')).text()).toMatch(/Publicidad por pedido\$ 14\.121Máximo \$ 28\.852Si pasa del máximo, cada pedido te hace perder dinero\./);
  expect((await card('¿Los pedidos llegan?')).text()).toMatch(/Pedidos entregados74 ?%Llegaron 20 de 27\. Volvieron 7\./);
  expect((await card('¿Vale la pena tu tiempo?')).text()).toMatch(/Ganancia por hora\$ 31\.300Registraste 10 h\./);
});

test('it says what each product leaves, and it adds up to what was left', async () => {
  Object.assign(home(), december());
  open('/');
  const products = await card('Qué te deja cada producto');
  expect(products.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual([
    'Cepillo de vapor$ 409.000Entregados: 20 de 33 pedidos', 'Organizador de cables-$ 96.000Sin pedidos todavía',
  ]);
});

test('the days with orders are said one by one, and the cancelled ones are not there', async () => {
  const server = home();
  Object.assign(server, december());
  server.orders.push(orderRow({ state: 'cancelled', placed_on: '2026-12-09', cancelled_on: '2026-12-09' }));
  open('/');
  const days = await card('¿Qué días te piden?');
  expect(days.text()).toContain('33 pedidos en diciembre.');
  expect(days.getAllByRole('listitem').map((day) => plain(day.querySelector('.hidden')?.textContent))).toEqual([
    '2 de diciembre: 4 pedidos', '3 de diciembre: 23 pedidos', '14 de diciembre: 4 pedidos', '20 de diciembre: 2 pedidos',
  ]);
  // 1 December 2026 is a Tuesday, the second column of a week that begins on Monday.
  expect(document.querySelector('.month > li')).toHaveStyle({ gridColumnStart: '2' });
});

test('what needs an answer comes with its button', async () => {
  Object.assign(home(), december());
  open('/');
  const now = await card('Qué hacer ahora');
  expect(now.getByText('Confirma 4 pedidos.')).toBeVisible();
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
  expect(lost.text()).toContain('Por cada $ 100 que entran, pierdes 100.');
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
  // The month as boxes: what is gone, one test, and what is not enough for another.
  expect([...document.querySelectorAll<HTMLElement>('.tests > span')].map(({ className, style }) => [className, style.flexGrow])).toEqual([['spent', '466000'], ['', '210000'], ['spare', '14000']]);
});

test('what Meta says of today is not counted as free', async () => {
  home().metaPending = [{ product_id: null, day: '2026-12-23', main_minor: 40_000 }];
  open('/');
  const budget = await card('Presupuesto de pruebas');
  expect(row(budget, 'Ya gastado en publicidad')).toBe('-$ 40.000');
  expect(row(budget, 'Libre')).toBe('$ 650.000');
});

test('a budget already passed says by how much', async () => {
  home().entries = [entryRow({ amount_minor: 700_000 })];
  open('/');
  const budget = await card('Presupuesto de pruebas');
  expect(budget.getByText('Este mes no alcanza para otra prueba completa.')).toBeVisible();
  expect(row(budget, 'Te pasaste por')).toBe('$ 10.000');
  expect([...document.querySelectorAll('.tests > span')].map(({ className }) => className)).toEqual(['spent']);
});

test('the first time, it says where to start and how many tests the budget allows', async () => {
  home();
  open('/');
  expect(await screen.findByRole('heading', { name: 'Empieza por un producto' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Revisar un producto' })).toHaveAttribute('href', '/radar');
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

test('with orders and no money yet, it shows the days and makes up no figure', async () => {
  home().orders = [orderRow({ placed_on: '2026-12-21' })];
  open('/');
  expect((await card('¿Qué días te piden?')).text()).toContain('1 pedido en diciembre.');
  expect(screen.getByText(/Hay 1 pedido por llegar/)).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Qué te deja cada producto' })).not.toBeInTheDocument();
  expect(plain(screen.getByRole('main').textContent)).not.toMatch(/\$ 0(?!\d)/);
});

test('a month that is over, with orders and no money, does not say that it is empty', async () => {
  home().orders = [
    orderRow({ state: 'delivered', placed_on: '2026-11-28', shipped_on: '2026-11-29', delivered_on: '2026-12-03' }),
    orderRow({ state: 'shipped', placed_on: '2026-11-28', shipped_on: '2026-11-29' }),
  ];
  open('/?month=2026-11');
  expect((await card('¿Qué días te piden?')).text()).toContain('2 pedidos en noviembre.');
  expect(screen.queryByText('No hay nada registrado en noviembre.')).not.toBeInTheDocument();
  expect(screen.getByText(/^No terminó ningún pedido/)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Qué falta para medir' })).toBeVisible();
});

test('with money and no orders, each question says what is missing to answer it', async () => {
  home().entries = [entryRow({ type: 'other_income', amount_minor: 50_000 })];
  open('/');
  expect((await card('¿La publicidad se paga sola?')).text()).toContain('No has registrado publicidad.');
  expect((await card('¿Los pedidos llegan?')).text()).toContain('20 pedidos terminados.');
  expect((await card('¿Vale la pena tu tiempo?')).text()).toContain('No has registrado tiempo.');
  expect(screen.queryByRole('heading', { name: '¿Qué días te piden?' })).not.toBeInTheDocument();
  expect(plain(screen.getByRole('main').textContent)).not.toMatch(/\$ 0(?!\d)/);
});

test('from Home, a movement is one step away', async () => {
  Object.assign(home(), december());
  open('/');
  await userEvent.click(await screen.findByRole('link', { name: 'Registrar' }));
  expect(await screen.findByRole('dialog', { name: 'Registrar un movimiento' })).toBeVisible();
});
