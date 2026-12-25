import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { fakeServer, orderRow } from '../../test/server.ts';
import { CUSTOMER, ROLLER_ROW, shopCsv, shopRows } from '../../test/shop.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const choose = async (file: File) => { await userEvent.upload(await screen.findByLabelText(/^Elegir (el archivo|otro)/), file); };
const told = (table: HTMLElement) => within(table).getAllByRole('row').map((row) => plain([...row.children].map(({ textContent }) => textContent).join(': ')));
const file = (...orders: ReturnType<typeof shopRows>[]) => new File([shopCsv(orders.flat())], 'orders_export_1.csv');

const BOTH = [{ Total: '151800.00' }, ROLLER_ROW] as const;
const SENT = { 'Fulfillment Status': 'fulfilled', 'Fulfilled at': '2026-12-07 08:00:00 -0500' };

function withLamp() {
  const server = fakeServer(profile);
  server.products.push({ id: 'p-lamp', name: 'Lámpara de luna' });
  return server;
}
/** The file of the supplier, which knows the number of the shop. */
const dropi = (...rows: [id: number, shop: string, total: string, state: string][]) =>
  new File([['ID;NÚMERO DE PEDIDO EN SHOPIFY;FECHA;PRODUCTO;TOTAL;PRECIO FLETE;ESTATUS', ...rows.map(([id, shop, total, state]) => [id, shop, '2026-12-06', 'Lámpara de luna', total, '14.500', state].join(';'))].join('\n')], 'dropi.csv');

test('the file of Shopify is recognized: it only asks for the products it doesn\'t know', async () => {
  const server = withLamp();
  open('/ledger/import');
  await choose(file(shopRows('#1041', ...BOTH), shopRows('#1042', SENT), shopRows('#1043', { Currency: 'USD', Total: '25.50' }), shopRows('#1044', { 'Created at': '' })));

  expect(await screen.findByText('Es el archivo de pedidos de Shopify, y la app ya conoce sus columnas. Tiene 4 pedidos.')).toBeInTheDocument();
  expect(screen.queryByRole('columnheader', { name: 'En tu archivo' })).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Lámpara de luna' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Rodillo quitapelos' })).toHaveDisplayValue('Es nuevo: crearlo');
  await press('Seguir');

  const fresh = await card('Pedidos nuevos');
  expect(fresh.text()).toContain('2De los 4 que tiene el archivo. Suman $ 251.700.');
  expect(told(fresh.getByRole('table'))).toEqual(['En camino: 1', 'Por enviar: 1']);
  expect(fresh.text()).toContain('Shopify casi nunca sabe cuáles llegaron. Eso lo dices tú, o el archivo de tu proveedor, como el de Dropi.');
  expect(fresh.text()).toContain('Se crea 1 producto: Rodillo quitapelos.');
  const others = await card('Los otros 2');
  expect(others.text()).toContain('1 no está en pesosLa app solo suma ventas en pesos colombianos.');
  expect(told(others.getByRole('table'))).toEqual(['Fila 6: No tiene una fecha que se entienda']);
  expect(screen.getByText('Hay 1 pedido con más de un producto. Su total se reparte entre sus productos.')).toBeInTheDocument();
  // Looking left nothing behind.
  expect([server.orders, server.products.length]).toEqual([[], 1]);

  await press('Traer 2 pedidos');
  expect(await screen.findByRole('heading', { name: 'Listo: entraron 2 pedidos' })).toHaveFocus();
  expect(server.orders.map(({ shop_number, amount_minor, state }) => [shop_number, amount_minor, state])).toEqual([['1041', 108_475, 'placed'], ['1041', 43_325, 'placed'], ['1042', 99_900, 'shipped']]);
  const sent = JSON.stringify(server.calls);
  expect(Object.values(CUSTOMER).filter((word) => sent.includes(word))).toEqual([]);

  await press('Traer otro archivo');
  await choose(file(shopRows('#1041', ...BOTH), shopRows('#1042', SENT)));
  await press('Seguir');
  expect((await card('Nada nuevo')).text()).toContain('Los 2 pedidos del archivo ya los tenías. No se repiten.');
});

test('the file of the supplier says how the sales of the shop ended, and what each parcel cost', async () => {
  const server = withLamp();
  open('/ledger/import');
  await choose(file(shopRows('#1041', { ...BOTH[0], ...SENT }, ROLLER_ROW), shopRows('#1042', SENT), shopRows('#1043', SENT), shopRows('#1044')));
  await press('Seguir');
  await press('Traer 4 pedidos');
  server.orders.filter(({ shop_number }) => shop_number === '1043').forEach((order) => { Object.assign(order, { state: 'delivered', delivered_on: '2026-12-09' }); });

  await press('Traer otro archivo');
  await choose(dropi([1, '#1041', '151.800', 'ENTREGADO'], [2, '1042', '99.900', 'DEVOLUCION'], [3, '1043', '99.900', 'EN REPARTO'], [4, '1044', '99.900', 'PENDIENTE']));
  expect(await screen.findByRole('combobox', { name: 'NÚMERO DE PEDIDO EN SHOPIFY' })).toHaveDisplayValue('Número del pedido en Shopify');
  await press('Seguir');
  const ended = await card('Lo que cambió');
  // The one that arrived by hand gets its shipping, and stays arrived.
  expect(ended.text()).toContain('3De los 4 que tiene el archivo. Ya los tenías.');
  expect(told(ended.getByRole('table'))).toEqual(['Llegaron: 1', 'Volvieron: 1', 'En camino: 1', 'Envíos que se anotan como gasto: $ 43.500']);
  expect((await card('El otro')).text()).toContain('1 ya lo tenías');
  await press('Actualizar 3 pedidos');
  expect(await screen.findByRole('heading', { name: 'Listo: se actualizaron 3 pedidos' })).toBeInTheDocument();
  expect(server.orders.map(({ shop_number, state }) => [shop_number, state])).toEqual([['1041', 'delivered'], ['1041', 'delivered'], ['1042', 'returned'], ['1043', 'delivered'], ['1044', 'placed']]);
  expect(server.entries.filter(({ type }) => type === 'shipping')).toHaveLength(3);
  expect(server.entries.filter(({ type }) => type === 'sale').map(({ main_minor }) => main_minor)).toEqual([108_475, 43_325]);

  // The same one again: one of them says less than what the app knows.
  await press('Traer otro archivo');
  await choose(dropi([1, '#1041', '151.800', 'ENTREGADO'], [3, '1043', '99.900', 'EN REPARTO']));
  await press('Seguir');
  await screen.findByRole('heading', { name: 'Nada nuevo' });
  expect((await card('Los otros 2')).text()).toContain('1 está distinto en la appLo corregiste, o la app supo después algo más nuevo. Se queda como está.');
});

test('when all of them ended, it says so', async () => {
  const server = withLamp();
  server.orders.push(orderRow({ product_id: 'p-lamp', shop_number: '1042', amount_minor: 99_900, placed_on: '2026-12-05', state: 'shipped', shipped_on: '2026-12-07' }));
  server.fromShop.add(server.orders[0]?.id ?? '');
  open('/ledger/import');
  await choose(dropi([2, '1042', '99.900', 'ENTREGADO']));
  await press('Seguir');
  expect((await card('Ahora sabes cómo terminaron')).text()).toContain('1De la fila que tiene el archivo. Ya lo tenías.');
});

test('a sale of the shop that was written by hand is asked about', async () => {
  const server = withLamp();
  server.orders.push(orderRow({ product_id: 'p-lamp', amount_minor: 99_900, placed_on: '2026-12-05' }), orderRow({ product_id: 'p-lamp', amount_minor: 99_900, placed_on: '2026-12-05', shop_number: '900' }));
  open('/ledger/import');
  await choose(file(shopRows('#1041'), shopRows('#1042')));
  await press('Seguir');
  // The one with another number is another sale.
  expect((await card('El otro')).text()).toContain('1 se parece a uno que anotaste a mano');
  expect(screen.getByRole('button', { name: 'Traer 1 pedido' })).toBeInTheDocument();
});

test('how to get the file from Shopify, and choosing it right there', async () => {
  withLamp();
  open('/ledger/import');
  await press('Cómo bajarlo de Shopify');
  const sheet = within(await screen.findByRole('dialog', { name: 'Bajar tus pedidos de Shopify' }));
  expect(sheet.getByRole('link', { name: /Abrir Shopify/ })).toHaveAttribute('href', 'https://admin.shopify.com');
  await userEvent.upload(sheet.getByLabelText('Elegir el archivo'), file(shopRows('#1041')));
  expect(await screen.findByText(/Es el archivo de pedidos de Shopify.* Tiene 1 pedido\./)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a link can open the way to get it', async () => {
  withLamp();
  open('/ledger/import?how=shop');
  expect(await screen.findByRole('dialog', { name: 'Bajar tus pedidos de Shopify' })).toBeInTheDocument();
});
