import 'fake-indexeddb/auto';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { App } from '../../app/App.tsx';
import { routes } from '../../app/routes.tsx';
import { clearCache } from '../../lib/offlineCache.ts';
import { profile } from '../../test/profile.ts';
import { entryRow, fakeServer, orderRow } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';

const BRUSH = { id: 'p-brush', name: 'Cepillo de vapor' };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(path = '/ledger/orders') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} />);
  return router;
}
function shop() {
  const server = fakeServer(profile);
  server.products = [BRUSH];
  return server;
}
const plain = (text: string | null | undefined) => text?.replace(/\s/g, ' ');
const card = async (name: string) => within((await screen.findByRole('heading', { name })).closest('section') as HTMLElement);
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }));
const closed = () => waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
const shipped = (day: string, note: string, row = {}) => orderRow({ state: 'shipped', placed_on: '2026-12-10', shipped_on: day, note, ...row });
/** What the ledger says now, cancelled entries included. */
const written = (server: ReturnType<typeof shop>) => server.entries.map(({ type, day, main_minor }) => [type, day, main_minor]);

const saleForm = async () => {
  open('/ledger?open=new');
  const form = await sheet('Registrar un movimiento');
  await userEvent.click(form.getByLabelText('Venta'));
  return form;
};

test('the orders that have been on their way for more than 5 days come first, the oldest on top', async () => {
  const server = shop();
  server.orders = [orderRow({ placed_on: '2026-12-22' }), shipped('2026-12-18', 'Guía 3'), shipped('2026-12-17', 'Guía 2'), shipped('2026-12-15', 'Guía 1')];
  open();
  const ask = await card('¿Qué pasó con estos 2?');
  expect(ask.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual([
    expect.stringContaining('Salió hace 8 días, el 15 de diciembre. Guía 1'), expect.stringContaining('Salió hace 6 días, el 17 de diciembre. Guía 2'),
  ]);
  expect((await card('En camino')).getByText(/Guía 3/)).toBeVisible();
  expect((await card('Por enviar')).getByText('Lo pidieron ayer, el 22 de diciembre.')).toBeVisible();
  expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('¿Qué pasó con estos 2?');
  expect(plain((await card('Dinero pendiente')).getByText(/\$/).textContent)).toBe('$ 359.600');
});

test('an order says its number: the one of the shop, or the one of the supplier', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-22', 'Guía 1', { id: 'o-file', supplier_number: '70022' }), shipped('2026-12-22', 'Guía 2', { supplier_number: '70023', shop_number: '1041' })];
  open('/ledger/orders?open=o-file');
  expect(await screen.findByText(/^Salió ayer.*Pedido #70022\. Guía 1$/)).toBeInTheDocument();
  expect(screen.getByText(/^Salió ayer.*Pedido #1041\. Guía 2$/)).toBeInTheDocument();
  expect((await sheet(BRUSH.name)).getByText('1 unidad. Pedido #70022. Guía 1')).toBeInTheDocument();
});

test('one tap says it arrived, the sale is recorded, and another takes it back', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  await userEvent.click((await card('¿Qué pasó con este pedido?')).getByRole('button', { name: 'Llegó' }));
  const said = await screen.findByText('Cepillo de vapor: llegó hoy.');
  expect(screen.queryByText(/Guía 1/)).not.toBeInTheDocument();
  expect(written(server)).toEqual([['sale', '2026-12-23', 89_900]]);

  await userEvent.click(within(said.parentElement as HTMLElement).getByRole('button', { name: 'Deshacer' }));
  expect(await screen.findByText(/Guía 1/)).toBeVisible();
  expect(server.orders[0]).toMatchObject({ state: 'shipped', shipped_on: '2026-12-15', delivered_on: null });
  expect(written(server)).toEqual([['sale', '2026-12-23', 89_900], ['sale', '2026-12-23', -89_900]]);
});

test('from an old list, what was done on another device stays, and the person is told', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  const ask = await card('¿Qué pasó con este pedido?');
  Object.assign(server.orders[0] ?? {}, { state: 'returned', returned_on: '2026-12-22' });
  await userEvent.click(ask.getByRole('button', { name: 'Llegó' }));
  expect(await screen.findByText('Ese pedido ya había cambiado. La lista ya está al día.')).toBeVisible();
  expect(server.orders[0]).toMatchObject({ state: 'returned', returned_on: '2026-12-22', delivered_on: null });
  await waitFor(() => { expect(screen.queryByText(/Guía 1/)).not.toBeInTheDocument(); });
});

test('marked as arrived on another device on another day, the day of that sale stays', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  const ask = await card('¿Qué pasó con este pedido?');
  Object.assign(server.orders[0] ?? {}, { state: 'delivered', delivered_on: '2026-12-20' });
  await userEvent.click(ask.getByRole('button', { name: 'Llegó' }));
  expect(await screen.findByText('Ese pedido ya había cambiado. La lista ya está al día.')).toBeVisible();
  expect(server.orders[0]).toMatchObject({ state: 'delivered', delivered_on: '2026-12-20' });
});

test('undoing what changed elsewhere since is said once', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  await userEvent.click((await card('¿Qué pasó con este pedido?')).getByRole('button', { name: 'Llegó' }));
  const undo = await screen.findByRole('button', { name: 'Deshacer' });
  Object.assign(server.orders[0] ?? {}, { state: 'returned', returned_on: '2026-12-23' });
  await userEvent.click(undo);
  expect(await screen.findAllByText('Ese pedido ya había cambiado. La lista ya está al día.')).toHaveLength(1);
});

test('after marking one from the list, the focus goes to what was said of it', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1'), shipped('2026-12-16', 'Guía 2')];
  open();
  await userEvent.click((await card('¿Qué pasó con estos 2?')).getAllByRole('button', { name: 'Llegó' })[0] as HTMLElement);
  expect((await screen.findByText('Cepillo de vapor: llegó hoy.')).parentElement).toHaveFocus();
});

test('an order that comes back is not a sale, and asks what the return cost', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Volvió' }));
  const back = await sheet('El pedido volvió');
  await userEvent.type(await back.findByLabelText('¿Cuánto te cobraron por devolverlo?'), '9.5');
  await userEvent.click(back.getByRole('button', { name: 'Guardar ese costo' }));
  expect(back.getByRole('alert')).toHaveTextContent('No sabemos si son');
  await userEvent.clear(back.getByLabelText('¿Cuánto te cobraron por devolverlo?'));
  await userEvent.type(back.getByLabelText('¿Cuánto te cobraron por devolverlo?'), '9.000{Enter}');
  await closed();
  expect(server.entries).toMatchObject([{ type: 'return_shipping', day: '2026-12-23', main_minor: 9_000, order_id: server.orders[0]?.id }]);
  expect(server.orders[0]?.state).toBe('returned');

  // Once it is recorded, it isn't asked again.
  await userEvent.click(screen.getByRole('link', { name: 'Ver el que terminó' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Cepillo de vapor' }));
  const again = await sheet('El pedido volvió');
  expect(await again.findByRole('rowheader', { name: 'Envío de devolución' })).toBeVisible();
  expect(again.queryByLabelText('¿Cuánto te cobraron por devolverlo?')).not.toBeInTheDocument();
  expect(plain(again.getByRole('rowheader', { name: /^Perdiste/ }).nextElementSibling?.textContent)).toBe('$ 9.000');
});

test('a return by mistake goes back to where the order was', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Volvió' }));
  await userEvent.click((await sheet('El pedido volvió')).getByRole('button', { name: 'Me equivoqué, sigue en camino' }));
  await closed();
  expect(server.orders[0]).toMatchObject({ state: 'shipped', shipped_on: '2026-12-15', returned_on: null });
});

test('a sale on its way waits in Orders, and is not in the month', async () => {
  const server = shop();
  const form = await saleForm();
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '89.900');
  await userEvent.selectOptions(form.getByLabelText('Qué vendiste'), 'Cepillo de vapor');
  await userEvent.click(form.getByLabelText('En camino'));
  expect(form.getByText('Contará como venta cuando llegue. Mientras tanto la ves en Pedidos, como dinero pendiente.')).toBeVisible();
  await userEvent.type(form.getByLabelText('Guía o nota (opcional)'), 'Guía 48210');
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  await closed();
  expect((await card('En camino')).getByText(/Guía 48210/)).toBeVisible();
  expect(server.orders).toMatchObject([{ product_id: BRUSH.id, units: 1, amount_minor: 89_900, state: 'shipped', placed_on: '2026-12-23', shipped_on: '2026-12-23', note: 'Guía 48210' }]);

  await userEvent.click(screen.getByRole('link', { name: 'Movimientos' }));
  const pending = await card('Pendiente');
  expect(plain(pending.getByText(/\$/).textContent)).toBe('$ 89.900');
  expect(pending.getByText('1 pedido por llegar')).toBeVisible();
  expect(plain(screen.getByRole('rowheader', { name: 'Entró' }).nextElementSibling?.textContent)).toBe('$ 0');
});

test('a sale that already arrived has to say when it was ordered, so the days it took are not made up', async () => {
  const server = shop();
  const form = await saleForm();
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '89.900');
  await userEvent.selectOptions(form.getByLabelText('Qué vendiste'), 'Cepillo de vapor');
  await userEvent.click(form.getByLabelText('Ya llegó'));
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  expect(form.getByRole('alert')).toHaveTextContent('Elige hoy o un día anterior.');
  expect(form.getByLabelText('Qué día lo pidieron')).toHaveFocus();
  await userEvent.type(form.getByLabelText('Qué día lo pidieron'), '2026-12-20');
  await userEvent.clear(form.getByLabelText('Qué día llegó'));
  await userEvent.type(form.getByLabelText('Qué día llegó'), '2026-12-19');
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  expect(form.getByRole('alert')).toHaveTextContent('Elige un día desde el 20 de diciembre hasta hoy.');
  await userEvent.clear(form.getByLabelText('Qué día llegó'));
  await userEvent.type(form.getByLabelText('Qué día llegó'), '2026-12-22');
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  await closed();
  expect((await card('Ayer, 22 de diciembre')).getByText('+$ 89.900')).toBeVisible();
  expect(server.orders).toMatchObject([{ state: 'delivered', placed_on: '2026-12-20', delivered_on: '2026-12-22' }]);
});

test('a sale needs what was sold and how many', async () => {
  const server = shop();
  const form = await saleForm();
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '89.900{Enter}');
  expect(form.getByRole('alert')).toHaveTextContent('Elige qué vendiste.');
  expect(form.getByLabelText('Qué vendiste')).toHaveFocus();
  await userEvent.selectOptions(form.getByLabelText('Qué vendiste'), 'Cepillo de vapor');
  await userEvent.clear(form.getByLabelText('Cuántas unidades'));
  await userEvent.type(form.getByLabelText('Cuántas unidades'), '1,5{Enter}');
  expect(form.getByRole('alert')).toHaveTextContent('Escribe cuántas unidades, de 1 a 10.000.');
  expect(server.orders).toEqual([]);
});

test('when the answer is lost, saving the sale again leaves one order', async () => {
  const server = shop();
  const form = await saleForm();
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '89.900');
  await userEvent.selectOptions(form.getByLabelText('Qué vendiste'), 'Cepillo de vapor');
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No llegó la respuesta');
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  await closed();
  expect(server.orders).toHaveLength(1);
});

test('when the answer is lost and where the sale is changes, the order is where the person said last', async () => {
  const server = shop();
  const form = await saleForm();
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '89.900');
  await userEvent.selectOptions(form.getByLabelText('Qué vendiste'), 'Cepillo de vapor');
  await userEvent.click(form.getByLabelText('Ya llegó'));
  await userEvent.type(form.getByLabelText('Qué día lo pidieron'), '2026-12-20');
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No llegó la respuesta');
  await userEvent.click(form.getByLabelText('Por enviar'));
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  await closed();
  expect(server.orders).toMatchObject([{ state: 'placed', placed_on: '2026-12-20', delivered_on: null }]);
  expect(server.entries.reduce((sum, { main_minor }) => sum + main_minor, 0)).toBe(0);
});

test('orders marked one after the other are all recorded', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1'), shipped('2026-12-16', 'Guía 2'), shipped('2026-12-17', 'Guía 3')];
  open();
  const arrived = (await card('¿Qué pasó con estos 3?')).getAllByRole('button', { name: 'Llegó' });
  server.delay = 100;
  for (const button of arrived) await userEvent.click(button);
  await waitFor(() => { expect(screen.queryAllByText(/Guía/)).toEqual([]); }, { timeout: 3_000 });
  expect(server.orders.map(({ state }) => state)).toEqual(['delivered', 'delivered', 'delivered']);
});

test('on a wifi with no way out, a change says at once that it failed, and does not wait for the lists to say it was done', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open();
  const arrived = (await card('¿Qué pasó con este pedido?')).getByRole('button', { name: 'Llegó' });
  server.online = false;
  await userEvent.click(arrived);
  expect(await screen.findByRole('alert')).toHaveTextContent('No llegó la respuesta');
  server.online = true;
  server.readsHang = true;
  await userEvent.click(arrived);
  expect(await screen.findByText('Cepillo de vapor: llegó hoy.', undefined, { timeout: 4_000 })).toBeVisible();
}, 10_000);

test('an order offers only the costs it can take', async () => {
  const server = shop();
  server.orders = [orderRow({ state: 'delivered', delivered_on: '2026-12-20' })];
  open(`/ledger/orders?open=${server.orders[0]?.id ?? ''}`);
  await userEvent.click((await sheet('Cepillo de vapor')).getByRole('button', { name: 'Agregar un costo' }));
  const form = await sheet('Agregar un costo');
  await userEvent.click(form.getByLabelText('Otro'));
  const kinds = within(form.getByLabelText('Qué fue')).getAllByRole('option').map(({ textContent }) => textContent);
  expect(kinds).toContain('Envío de devolución');
  expect(kinds).not.toContain('Reembolso a un cliente');
});

test('an order shows its days, what it cost and what it leaves, and takes another cost', async () => {
  const server = shop();
  const order = shipped('2026-12-15', 'Guía 1', { units: 2 });
  server.orders = [order];
  server.entries = [entryRow({ type: 'product_cost', day: '2026-11-30', amount_minor: 28_000, product_id: BRUSH.id, order_id: order.id })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: 'Cepillo de vapor' }));
  const detail = await sheet('Cepillo de vapor');
  expect(detail.getByText('2 unidades. Guía 1')).toBeVisible();
  expect(detail.getByText('10 de diciembre')).toBeVisible();
  const value = async (name: RegExp) => plain((await detail.findByRole('rowheader', { name })).nextElementSibling?.textContent);
  expect(await value(/^Producto/)).toBe('-$ 28.000');
  expect(await value(/^Si llega, te deja/)).toBe('$ 61.900');

  await userEvent.click(detail.getByRole('button', { name: 'Agregar un costo' }));
  const form = await sheet('Agregar un costo');
  expect(form.queryByLabelText('Venta')).not.toBeInTheDocument();
  await userEvent.click(form.getByLabelText('Envío'));
  expect(form.queryByLabelText('Para qué producto')).not.toBeInTheDocument();
  await userEvent.type(form.getByLabelText('Cuánto'), '14.500{Enter}');
  await waitFor(async () => { expect(await value(/^Si llega, te deja/)).toBe('$ 47.400'); });
  expect(server.entries[1]).toMatchObject({ type: 'shipping', order_id: order.id, product_id: BRUSH.id });
});

test('an order without costs says so instead of calling it all profit', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open(`/ledger/orders?open=${server.orders[0]?.id ?? ''}`);
  const detail = await sheet('Cepillo de vapor');
  expect(await detail.findByText('Aún no registras lo que te costó este pedido.')).toBeVisible();
  expect(detail.queryByText(/te deja/)).not.toBeInTheDocument();
});

test('the day of a change is chosen in the order, and can’t be before the last one', async () => {
  const server = shop();
  server.orders = [shipped('2026-12-15', 'Guía 1')];
  open(`/ledger/orders?open=${server.orders[0]?.id ?? ''}`);
  const detail = await sheet('Cepillo de vapor');
  const day = detail.getByLabelText('Qué día');
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-14');
  await userEvent.click(detail.getByRole('button', { name: 'Llegó' }));
  expect(detail.getByRole('alert')).toHaveTextContent('Elige un día desde el 15 de diciembre hasta hoy.');
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-19');
  await userEvent.click(detail.getByRole('button', { name: 'Llegó' }));
  await closed();
  expect(written(server)).toEqual([['sale', '2026-12-19', 89_900]]);
});

test('changing the price of an order that arrived changes its sale', async () => {
  const server = shop();
  const order = orderRow({ state: 'delivered', placed_on: '2026-12-10', shipped_on: '2026-12-11', delivered_on: '2026-12-20' });
  server.orders = [order];
  server.entries = [entryRow({ type: 'sale', day: '2026-12-20', amount_minor: 89_900, order_id: order.id, product_id: BRUSH.id })];
  open('/ledger');
  await userEvent.click(await screen.findByRole('link', { name: 'Venta entregada' }));
  await userEvent.click((await sheet('Venta entregada')).getByRole('link', { name: 'Ver el pedido' }));
  await userEvent.click((await sheet('Cepillo de vapor')).getByRole('button', { name: 'Cambiar el pedido' }));
  const form = await sheet('Cambiar el pedido');
  expect(form.queryByLabelText('En camino')).not.toBeInTheDocument();
  await userEvent.clear(form.getByLabelText('Qué día lo pidieron'));
  await userEvent.type(form.getByLabelText('Qué día lo pidieron'), '2026-12-12');
  await userEvent.click(form.getByRole('button', { name: 'Guardar cambios' }));
  expect(form.getByRole('alert')).toHaveTextContent('Salió el 11 de diciembre: elige ese día o uno anterior.');
  await userEvent.clear(form.getByLabelText('Qué día lo pidieron'));
  await userEvent.type(form.getByLabelText('Qué día lo pidieron'), '2026-12-10');
  await userEvent.clear(form.getByLabelText('Cuánto paga el cliente'));
  await userEvent.type(form.getByLabelText('Cuánto paga el cliente'), '79.900{Enter}');
  await waitFor(() => { expect(written(server)).toEqual([['sale', '2026-12-20', 89_900], ['sale', '2026-12-20', -89_900], ['sale', '2026-12-20', 79_900]]); });
  expect(server.orders[0]).toMatchObject({ state: 'delivered', amount_minor: 79_900 });
});

test('an order from another month opens from its link', async () => {
  const server = shop();
  server.orders = [orderRow({ state: 'delivered', placed_on: '2026-09-01', delivered_on: '2026-09-05' })];
  open(`/ledger/orders?open=${server.orders[0]?.id ?? ''}`);
  expect((await sheet('Cepillo de vapor')).getByText('5 de septiembre')).toBeVisible();
});

test('a cancelled order never counted, and can be recovered', async () => {
  const server = shop();
  server.orders = [orderRow({ placed_on: '2026-12-22' })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: 'Cepillo de vapor' }));
  await userEvent.click((await sheet('Cepillo de vapor')).getByRole('button', { name: 'Lo cancelaron' }));
  await closed();
  expect(server.orders[0]).toMatchObject({ state: 'cancelled', cancelled_on: '2026-12-23' });
  const finished = await card('Terminados en diciembre de 2026');
  expect(finished.getByRole('rowheader', { name: 'Cancelados' }).nextElementSibling).toHaveTextContent('1');

  await userEvent.click(finished.getByRole('link', { name: 'Ver el que terminó' }));
  expect(await screen.findByText('Lo cancelaron hoy, el 23 de diciembre.')).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Cepillo de vapor' }));
  await userEvent.click((await sheet('Cepillo de vapor')).getByRole('button', { name: 'Me equivoqué, sigue por enviar' }));
  await closed();
  expect(server.orders[0]).toMatchObject({ state: 'placed', cancelled_on: null });
});

test('what finished in earlier months is one tap away', async () => {
  const server = shop();
  server.orders = [orderRow({ state: 'delivered', placed_on: '2026-11-01', delivered_on: '2026-11-05', note: 'Guía 9' })];
  open('/ledger/orders?show=done');
  expect(await screen.findByText('Ningún pedido terminó en diciembre de 2026.')).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Noviembre de 2026' }));
  expect(await screen.findByText(/^Llegó .* el 5 de noviembre\. Guía 9$/)).toBeVisible();
});

test('with no orders it says how one gets here', async () => {
  shop();
  open();
  expect(await screen.findByText('No tienes pedidos por entregar. Cuando registres una venta, la sigues aquí hasta que llegue.')).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Registrar' }));
  expect((await sheet('Registrar un movimiento')).getByLabelText('Venta')).toBeChecked();
});
