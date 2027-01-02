import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BRUSH, CABLES, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, fakeServer, orderRow, testRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function numbers(data: Partial<ReturnType<typeof december>> = december()) {
  const server = fakeServer(profile);
  server.products = [BRUSH, CABLES];
  Object.assign(server, data);
  return server;
}
const bars = async () => within(await screen.findByRole('list', { name: 'Ganancia por semana' })).getAllByRole('link').map((bar) => plain(bar.getAttribute('aria-label')));

test('every figure answers a question and says what it means', async () => {
  numbers();
  open('/ledger/numbers');
  const won = await card('¿Gané?');
  expect(won.text()).toContain('Te quedaron$ 313.000');
  expect(won.text()).toMatch(/Margen neto17,4 ?%/);
  const ads = await card('¿La publicidad se paga sola?');
  expect(ads.text()).toContain('Publicidad por pedido$ 14.121');
  expect(ads.text()).toContain('Máximo $ 28.852');
  expect(ads.text()).toContain('Lo que trae cada peso$ 3,86Gastaste $ 466.000 y vendiste $ 1.798.000.');
  const arrives = await card('¿Los pedidos llegan?');
  expect(arrives.text()).toMatch(/Pedidos entregados74 ?%Llegaron 20 de 27\. Volvieron 7\./);
  expect(arrives.text()).toContain('Días en llegar4,2');
  expect(arrives.text()).toContain('Venta promedio$ 89.900');
});

test('what was kept says when the cost of the products that arrived is missing, and opens those orders', async () => {
  const data = december();
  numbers({ ...data, entries: data.entries.filter(({ type }) => type !== 'product_cost') });
  open('/ledger/numbers?month=2026-12');
  const won = await card('¿Gané?');
  expect(won.text()).toContain('Te quedaron$ 873.000Aquí falta lo que te costó el producto de 20 pedidos que llegaron: el resultado real es menor. Ver los pedidos');
  expect(won.getByRole('link', { name: 'Ver los pedidos' })).toHaveAttribute('href', expect.stringMatching(/^\/ledger\/orders\?show=done/));
});

test('each week is a bar, a sentence and a row of a table, and opens its entries', async () => {
  numbers();
  const router = open('/ledger/numbers');
  expect(await bars()).toEqual([
    '2 nov. Semana del 2–8 de noviembre: sin movimientos', '9 nov. Semana del 9–15 de noviembre: sin movimientos', '16 nov. Semana del 16–22 de noviembre: sin movimientos',
    '23 nov. Semana del 23–29 de noviembre: sin movimientos', '30 nov. Semana del 30 de noviembre – 6 de diciembre: sin movimientos',
    '7 dic. Semana del 7–13 de diciembre: ganaste $ 779.000', '14 dic. Semana del 14–20 de diciembre: perdiste $ 370.000', '21 dic. Semana del 21–27 de diciembre: perdiste $ 96.000',
  ]);
  await userEvent.click(screen.getByText('Ver como tabla'));
  expect(plain(screen.getByRole('rowheader', { name: /^14–20 de diciembre/ }).nextElementSibling?.textContent)).toBe('-$ 370.000');

  await userEvent.click(screen.getByRole('link', { name: /14–20 de diciembre/ }));
  expect(router.state.location.search).toBe('?week=2026-12-14');
  const week = await card('Semana del 14–20 de diciembre');
  expect(plain(week.getByRole('rowheader', { name: 'Te quedó' }).nextElementSibling?.textContent)).toBe('-$ 370.000');
  expect(screen.getAllByRole('link', { name: 'Publicidad' })).toHaveLength(1);
  await userEvent.click(week.getByRole('link', { name: 'Ver todo diciembre' }));
  expect(await screen.findByRole('heading', { name: 'Diciembre de 2026' })).toBeVisible();
});

test('each product says what it leaves, and they add up to the total', async () => {
  const data = december();
  data.entries.push(entryRow({ type: 'tool', day: '2026-12-10', amount_minor: 13_000 }));
  numbers(data);
  open('/ledger/numbers');
  const products = await card('Qué te deja cada producto');
  expect(products.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual([
    'Cepillo de vapor$ 409.000Entregados: 20 de 33 pedidos', 'Sin producto-$ 13.000Lo que no es de un solo producto', 'Organizador de cables-$ 96.000Sin pedidos todavía',
  ]);
  expect((await card('¿Gané?')).text()).toContain('$ 300.000');
});

test('one product at a time: its figures, its weeks and the entries behind them', async () => {
  numbers();
  const router = open('/ledger/numbers');
  await screen.findByRole('heading', { name: '¿Gané?' });
  await userEvent.selectOptions(screen.getByLabelText('Producto'), CABLES.name);
  expect((await card('¿Gané?')).text()).toContain('Has puesto $ 96.000');
  expect(screen.queryByRole('heading', { name: 'Qué te deja cada producto' })).not.toBeInTheDocument();
  expect((await bars()).at(-1)).toBe('21 dic. Semana del 21–27 de diciembre: perdiste $ 96.000');
  await userEvent.click(screen.getByRole('link', { name: /21–27 de diciembre/ }));
  expect(router.state.location.search).toBe('?week=2026-12-21&product=p-cables');
  expect((await card('Semana del 21–27 de diciembre')).text()).toContain('Organizador de cables');
});

test('one product says which costs are not in its figures, and does not deny the ads and the time of the whole business', async () => {
  const sold = orderRow({ state: 'delivered', placed_on: '2026-12-15', delivered_on: '2026-12-20' });
  numbers({ orders: [sold], entries: [entryRow({ type: 'sale', day: '2026-12-20', amount_minor: 89_900, product_id: BRUSH.id, order_id: sold.id }), entryRow({ amount_minor: 466_000 })] });
  open(`/ledger/numbers?product=${BRUSH.id}`);
  const won = await card('¿Gané?');
  expect(won.text()).toContain('Te quedaron$ 89.900');
  expect(won.text()).toContain('Lo que entró menos lo que salió de este producto. No incluye $ 466.000 que no son de un solo producto.');
  expect(won.text()).toContain('No has registrado tiempo para este producto.');
  expect((await card('¿La publicidad se paga sola?')).text()).toContain('No has registrado publicidad para este producto.');
});

/** A test of the brush that is over, with an order that arrived later, and an order of before that arrived in its days. */
function campaigns() {
  const own = orderRow({ state: 'delivered', placed_on: '2026-12-11', delivered_on: '2026-12-20' });
  const before = orderRow({ state: 'delivered', placed_on: '2026-12-02', delivered_on: '2026-12-11' });
  const of = { product_id: BRUSH.id };
  const server = numbers({ orders: [own, before], entries: [
    entryRow({ ...of, type: 'sale', day: '2026-12-20', amount_minor: 89_900, order_id: own.id }), entryRow({ ...of, type: 'product_cost', day: '2026-12-20', amount_minor: 20_000, order_id: own.id }),
    entryRow({ ...of, type: 'sale', day: '2026-12-11', amount_minor: 50_000, order_id: before.id }),
    entryRow({ ...of, day: '2026-12-11', amount_minor: 30_000 }), entryRow({ ...of, day: '2026-12-20', amount_minor: 7_000 }),
  ] });
  server.tests = [testRow({ id: 'brush-2', ...of, started_on: '2026-12-10', stopped_on: '2026-12-12' }), testRow({ id: 'brush-1', ...of, started_on: '2025-11-03', stopped_on: '2025-11-08' })];
  return server;
}

test('one campaign at a time: what its orders left whenever it was, its days, and the entries behind them', async () => {
  campaigns();
  const router = open('/ledger/numbers');
  await screen.findByRole('heading', { name: '¿Gané?' });
  expect(screen.queryByLabelText('Campaña')).not.toBeInTheDocument();
  await userEvent.selectOptions(screen.getByLabelText('Producto'), BRUSH.name);
  const campaign = await screen.findByLabelText('Campaña');
  expect(within(campaign).getAllByRole('option').map(({ textContent }) => textContent)).toEqual(['Todo el producto', '10 de diciembre', '3 de noviembre de 2025']);
  await userEvent.selectOptions(campaign, '10 de diciembre');
  expect(router.state.location.search).toBe('?product=p-brush&campaign=brush-2&from=2026-12-10&to=2026-12-23');
  await waitFor(async () => { expect((await card('¿Gané?')).text()).toContain('Te quedaron$ 39.900'); });
  expect((await card('¿Gané?')).text()).toContain('Lo que entró menos lo que salió de esta campaña.');
  expect((await card('¿La publicidad se paga sola?')).text()).toContain('Publicidad por pedido$ 30.000');
  expect((await bars()).slice(-3)).toEqual(['7 dic. Semana del 7–13 de diciembre: perdiste $ 30.000', '14 dic. Semana del 14–20 de diciembre: ganaste $ 69.900', '21 dic. Semana del 21–27 de diciembre: sin movimientos']);

  // Another period keeps the campaign, and another product lets go of it.
  await userEvent.selectOptions(screen.getByLabelText('Período'), 'Últimos 3 meses');
  expect(router.state.location.search).toContain('campaign=brush-2');
  await userEvent.click(screen.getByRole('link', { name: /14–20 de diciembre/ }));
  expect(router.state.location.search).toBe('?week=2026-12-14&product=p-brush&campaign=brush-2');
  const week = await card('Semana del 14–20 de diciembre');
  expect(week.text()).toContain('Cepillo de vapor. Campaña del 10 de diciembre');
  expect(plain(week.getByRole('rowheader', { name: 'Te quedó' }).nextElementSibling?.textContent)).toBe('$ 69.900');
});

test('a campaign of long ago ends when its last orders could be known, and another product lets go of it', async () => {
  campaigns();
  const router = open('/ledger/numbers?product=p-brush');
  await userEvent.selectOptions(await screen.findByLabelText('Campaña'), '3 de noviembre de 2025');
  expect(router.state.location.search).toBe('?product=p-brush&campaign=brush-1&from=2025-11-03&to=2025-12-08');
  expect(await screen.findByText(/^No hay nada registrado de esta campaña/)).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Producto'), CABLES.name);
  expect(router.state.location.search).toBe('?product=p-cables&from=2025-11-03&to=2025-12-08');
  expect(screen.queryByLabelText('Campaña')).not.toBeInTheDocument();
});

test('a campaign that is not of this product is no campaign', async () => {
  campaigns();
  open('/ledger/numbers?product=p-brush&campaign=gone');
  expect((await card('¿Gané?')).text()).toContain('de este producto.');
  expect(screen.getByLabelText('Campaña')).toHaveValue('');
});

test('a product that has not sold yet says the same', async () => {
  numbers({ orders: [], entries: [entryRow({ amount_minor: 466_000 }), entryRow({ type: 'product_cost', amount_minor: 28_000, product_id: BRUSH.id })] });
  open(`/ledger/numbers?product=${BRUSH.id}`);
  expect((await card('¿Gané?')).text()).toContain('No incluye $ 466.000 que no son de un solo producto.');
  await userEvent.selectOptions(screen.getByLabelText('Producto'), 'Organizador de cables');
  expect(await screen.findByText('No hay nada registrado de este producto en diciembre.')).toBeVisible();
});

test('three months, or the days that the person chooses', async () => {
  const data = december();
  data.entries.push(entryRow({ type: 'other_income', day: '2026-10-05', amount_minor: 100_000 }));
  numbers(data);
  open('/ledger/numbers');
  await screen.findByRole('heading', { name: '¿Gané?' });
  await userEvent.selectOptions(screen.getByLabelText('Período'), 'Últimos 3 meses');
  await waitFor(async () => { expect((await card('¿Gané?')).text()).toContain('$ 413.000'); });

  await userEvent.selectOptions(screen.getByLabelText('Período'), 'Elegir fechas…');
  await userEvent.clear(screen.getByLabelText('Desde'));
  expect(screen.getByRole('alert')).toHaveTextContent('Elige dos fechas, la primera antes que la última.');
  await userEvent.type(screen.getByLabelText('Desde'), '2026-12-22');
  await waitFor(async () => { expect((await card('¿Gané?')).text()).toContain('Has puesto $ 96.000'); });
});

test('with little data it says what is missing, and shows no zero or percentage in its place', async () => {
  numbers({ entries: [entryRow({ amount_minor: 124_000 })], orders: [orderRow(), orderRow(), orderRow()] });
  open('/ledger/numbers');
  expect((await card('¿Gané?')).text()).toContain('Has puesto $ 124.000 en diciembre. Hay 3 pedidos por llegar y ninguno entregado');
  const missing = await card('Qué falta para medir');
  expect(missing.text()).toContain('Margen neto');
  const ads = await card('Publicidad por pedido');
  expect(ads.text()).toContain('$ 41.333');
  expect(ads.text()).toContain('Aún no sabemos cuánto es demasiado: depende de cuántos pedidos lleguen.');
  expect(plain(screen.getByRole('main').textContent)).not.toMatch(/%|\$ 0\b/);
});

test('when every order loses money before counting ads, it says so instead of giving a limit', async () => {
  numbers({
    orders: Array.from({ length: 20 }, () => orderRow({ state: 'delivered', delivered_on: '2026-12-20', placed_on: '2026-12-15' })),
    entries: [entryRow({ type: 'sale', day: '2026-12-20', amount_minor: 1_000_000 }), entryRow({ type: 'product_cost', amount_minor: 1_400_000 }), entryRow({ amount_minor: 5_000 })],
  });
  open('/ledger/numbers');
  expect((await card('¿La publicidad se paga sola?')).text()).toContain('Cada pedido te hace perder dinero incluso sin publicidad. Revisa el precio y los costos.');
});

test('a period with nothing recorded says so', async () => {
  numbers({});
  open('/ledger/numbers?month=2026-10');
  expect(await screen.findByText('No hay nada registrado en octubre.')).toBeVisible();
  expect(screen.queryByRole('heading', { name: '¿Gané?' })).not.toBeInTheDocument();
});
