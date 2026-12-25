import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, fakeServer, noticeRow, orderRow, saleRow, shopRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const LAMP = { id: 'p-lamp', name: 'Lámpara de luna' };
const ROLLER = { id: 'p-roller', name: 'Rodillo quitapelos' };
const IN_SHOP = 'Lámpara Luna 3D con base';
const lamp = (amount = 99_900) => ({ product: '90', title: IN_SHOP, units: 1, amount });
const roller = (amount = 39_900) => ({ product: '88', title: ROLLER.name, units: 1, amount });

/** Some minutes after nine that day of December, wherever this runs: people see the time of their own phone. */
const at = (day: number, minutes: number) => new Date(2026, 11, day, 9, minutes).toISOString();

/** A shop that calls one of the products by another name. */
function shop() {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true, domain: 'a-shop.myshopify.com', since: '2026-12-05T15:00:00Z', created_told_at: '2026-12-05T15:00:00Z', updated_told_at: '2026-12-05T15:00:00Z', last_at: at(23, 40) });
  server.products = [LAMP, ROLLER];
  server.shopProducts = [{ shop_product: '90', title: IN_SHOP, product_id: null }, { shop_product: '88', title: ROLLER.name, product_id: ROLLER.id }];
  return server;
}
/** The row of orders of the shop, from 1035: a letter for each one. */
const numbers = (row: string) => Array.from(row, (letter, index) => ({ number: 1_035 + index, name: String(1_035 + index), state: { h: 'here', m: 'missing', s: 'soon', n: 'no_sale' }[letter] ?? '' }));
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }));
const closed = () => waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const said = async (text: string) => waitFor(() => { expect(screen.getAllByRole('status').map((one) => plain(one.textContent)).join(' ')).toContain(text); });
/** Two products that left together. */
const parcel = () => [
  orderRow({ id: 'o-lamp', product_id: LAMP.id, amount_minor: 108_475, state: 'shipped', placed_on: '2026-12-21', shipped_on: '2026-12-22', shop_number: '1041' }),
  orderRow({ id: 'o-roller', product_id: ROLLER.id, amount_minor: 43_325, state: 'shipped', placed_on: '2026-12-21', shipped_on: '2026-12-22', shop_number: '1041' }),
];

test('what waits for an answer goes first, and is in no figure', async () => {
  const server = shop();
  server.sales = [
    saleRow(1_044, { waits: 'product', lines: [lamp()] }), saleRow(1_046, { waits: 'product', lines: [lamp()] }),
    saleRow(1_045, { waits: 'same', lines: [roller()], like_order: 'o-hand' }), saleRow(1_040, { waits: 'currency', currency: 'USD', lines: [lamp(2_500)] }), saleRow(1_043, { lines: [roller()] }),
  ];
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, amount_minor: 39_900 })];
  open('/ledger/orders');
  const waiting = await card('3 ventas esperan una respuesta');
  expect(waiting.text()).toContain('Todavía no están en tus cuentas.');
  const asked = waiting.getAllByRole('listitem').map((item) => plain(item.textContent));
  expect(asked).toEqual([`¿Qué producto es «${IN_SHOP}»?2 ventas, $ 199.800. Shopify #1044 y #1046.Responder`, '¿Es la misma que anotaste?1 venta, $ 39.900. Shopify #1045.Comparar']);
  expect((await card('Dinero pendiente')).text()).toContain('$ 39.900De 1 pedido');
});

test('with nothing waiting and none missing, nothing is said about the shop', async () => {
  const server = shop();
  server.sales = [saleRow(1_043, { lines: [roller()] })];
  server.shopNumbers = numbers('hh');
  open('/ledger/orders');
  await screen.findByText(/^No tienes pedidos por entregar/);
  expect(screen.queryByRole('heading', { name: /respuesta|Falta/ })).toBeNull();
});

test('saying which product it is lets its sales in', async () => {
  const server = shop();
  server.sales = [saleRow(1_044, { waits: 'product', lines: [lamp()] }), saleRow(1_046, { waits: 'product', lines: [lamp()] })];
  open('/ledger/orders');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('link', { name: `Responder: ¿Qué producto es «${IN_SHOP}»?` }));
  const panel = await sheet('¿Qué producto es?');
  expect(plain(panel.getByText(/^En tu tienda se llama/).textContent)).toBe(`En tu tienda se llama «${IN_SHOP}».`);
  expect(plain(panel.getByText(/^Son 2 ventas/).textContent)).toBe('Son 2 ventas, $ 199.800. Las próximas entran sin preguntar.');
  // Nothing is chosen for them: a sale on the wrong product spoils its test.
  await user.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(panel.getByRole('combobox', { name: 'Para la app es' })).toHaveFocus();
  expect(panel.getByText('Elige qué vendiste.')).toBeVisible();
  await user.selectOptions(panel.getByRole('combobox', { name: 'Para la app es' }), LAMP.name);
  await user.click(panel.getByRole('button', { name: 'Guardar' }));
  await closed();
  await said('Entraron 2 ventas.');
  expect(server.shopProducts[0]?.product_id).toBe(LAMP.id);
  expect((await card('Por enviar')).getAllByRole('listitem')).toHaveLength(2);
  expect(screen.queryByRole('heading', { name: /esperan? una respuesta/ })).toBeNull();
});

test('a new product starts with the name it has in the shop', async () => {
  const server = shop();
  server.sales = [saleRow(1_044, { waits: 'product', lines: [lamp()] })];
  open('/ledger/orders?is=90');
  const user = userEvent.setup();
  const panel = await sheet('¿Qué producto es?');
  await user.selectOptions(panel.getByRole('combobox', { name: 'Para la app es' }), 'Agregar un producto…');
  const name = panel.getByRole('textbox', { name: 'Nombre del producto' });
  expect(name).toHaveValue(IN_SHOP);
  await user.clear(name);
  await user.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(name).toHaveFocus();
  await user.type(name, 'Lámpara Luna');
  await user.click(panel.getByRole('button', { name: 'Guardar' }));
  await closed();
  await said('Entró 1 venta.');
  expect(server.products.map((product) => product.name)).toContain('Lámpara Luna');
  expect((await card('Por enviar')).text()).toContain('Lámpara Luna');
});

test('a sale with two products to say needs both answers, and it is said', async () => {
  const server = shop();
  server.shopProducts.push({ shop_product: '91', title: 'Masajeador', product_id: null });
  server.sales = [saleRow(1_044, { waits: 'product', lines: [lamp(), { product: '91', title: 'Masajeador', units: 1, amount: 50_000 }] })];
  open('/ledger/orders?is=90');
  const panel = await sheet('¿Qué producto es?');
  expect(plain(panel.getByText(/^Es 1 venta/).textContent)).toBe('Es 1 venta, $ 99.900. Las próximas entran sin preguntar.');
  expect(panel.getByText('Trae otro producto que también falta decir.')).toBeVisible();
  await userEvent.selectOptions(panel.getByRole('combobox', { name: 'Para la app es' }), LAMP.name);
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  await closed();
  await said('Guardado. Todavía falta otra respuesta para que entre.');
  const asked = (await card('1 venta espera una respuesta')).getAllByRole('listitem');
  expect(asked.map((item) => plain(item.textContent))).toEqual(['¿Qué producto es «Masajeador»?1 venta, $ 50.000. Shopify #1044.Responder']);
});

test('the same sale told twice is compared, and stays one', async () => {
  const server = shop();
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, amount_minor: 39_900, note: 'Ana, de Cali' })];
  server.sales = [saleRow(1_045, { waits: 'same', lines: [roller()], like_order: 'o-hand' })];
  open('/ledger/orders');
  await userEvent.click(await screen.findByRole('link', { name: /^Comparar/ }));
  const panel = await sheet('¿Es la misma venta?');
  await panel.findByRole('heading', { name: 'La que anotaste' });
  const twins = ['La que anotaste', 'Shopify #1045'].map((name) => plain(panel.getByRole('heading', { name }).parentElement?.textContent));
  expect(twins).toEqual(['La que anotasteRodillo quitapelos23 de diciembre$ 39.900Por enviarAna, de Cali', 'Shopify #1045Rodillo quitapelos23 de diciembre$ 39.900Por enviar']);
  server.online = false;
  await userEvent.click(panel.getByRole('button', { name: 'Es la misma' }));
  expect(await panel.findByRole('alert')).toBeVisible();
  server.online = true;
  await userEvent.click(panel.getByRole('button', { name: 'Es la misma' }));
  await closed();
  await said('Queda una sola, con el número de Shopify.');
  expect(server.orders).toMatchObject([{ id: 'o-hand', note: 'Ana, de Cali', shop_number: '1045' }]);
});

test('written with another price, it says which one stays', async () => {
  const server = shop();
  server.sales = [saleRow(1_045, { waits: 'same', lines: [roller(48_000)], like_order: 'o-hand' })];
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, amount_minor: 39_900 })];
  open('/ledger/orders?same=5500001045');
  const panel = await sheet('¿Es la misma venta?');
  expect(plain((await panel.findByText(/^Si es la misma, el precio/)).textContent)).toBe('Si es la misma, el precio que queda es el de Shopify: $ 48.000.');
});

test('and which part of an order it is, though the price is not the same', async () => {
  const server = shop();
  server.sales = [saleRow(1_045, { waits: 'same', lines: [roller(48_000), { ...lamp(100_000), product: '91' }], like_order: 'o-hand' })];
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, amount_minor: 39_900 })];
  open('/ledger/orders?same=5500001045');
  const panel = await sheet('¿Es la misma venta?');
  expect(plain((await panel.findByText(/^Parte de un pedido/)).textContent)).toBe('Parte de un pedido de $ 148.000.');
});

test('or they are two sales', async () => {
  const server = shop();
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, amount_minor: 39_900 })];
  server.sales = [saleRow(1_045, { waits: 'same', lines: [lamp(100_000), roller()], like_order: 'o-hand' })];
  server.shopProducts = server.shopProducts.map((row) => ({ ...row, product_id: row.product_id ?? LAMP.id }));
  open('/ledger/orders?same=5500001045');
  const panel = await sheet('¿Es la misma venta?');
  // Only the product they have in common is compared, and the rest is said.
  const theirs = plain((await panel.findByRole('heading', { name: 'Shopify #1045' })).parentElement?.textContent);
  expect(theirs).toBe('Shopify #1045Rodillo quitapelos23 de diciembre$ 39.900Por enviarParte de un pedido de $ 139.900.');
  await userEvent.click(panel.getByRole('button', { name: 'Son dos ventas' }));
  await closed();
  await said('Se anotó como otra venta.');
  expect(server.orders).toHaveLength(3);
});

test('an order of the shop says its number, and what it is a part of', async () => {
  const server = shop();
  server.orders = parcel();
  open('/ledger/orders');
  const road = await card('En camino');
  expect(road.getAllByRole('listitem').map((item) => plain(item.textContent))).toEqual([expect.stringContaining('Pedido #1041.'), expect.stringContaining('Pedido #1041.')]);
  await userEvent.click(road.getByRole('link', { name: LAMP.name }));
  const panel = await sheet(LAMP.name);
  expect(panel.getByText('1 unidad. Pedido #1041')).toBeVisible();
  const whole = (await panel.findByRole('heading', { name: /^Es parte de un pedido/ })).closest('section') as HTMLElement;
  expect(plain(whole.querySelector('h3')?.textContent)).toBe('Es parte de un pedido de $ 151.800');
  expect(within(whole).getAllByRole('row').map((row) => plain(row.textContent))).toEqual(['Lámpara de luna$ 108.475', 'Rodillo quitapelos$ 43.325']);
  expect(whole.textContent).toContain('Van en el mismo paquete. Lo que marques aquí se marca también en Rodillo quitapelos.');
  expect(panel.getByText(/Que diga «pagado» no quiere decir que llegó/)).toBeVisible();
});

test('one written by hand has no number and no parts', async () => {
  const server = shop();
  server.orders = [orderRow({ id: 'o-hand', product_id: ROLLER.id, state: 'shipped', shipped_on: '2026-12-23' })];
  open('/ledger/orders?open=o-hand');
  const panel = await sheet(ROLLER.name);
  expect(panel.queryByText(/#|pagado/)).toBeNull();
  expect(server.calls.filter(({ path }) => path === '/rest/v1/orders')).toHaveLength(2);
});

test('what happened to a parcel is said once, and undone once', async () => {
  const server = shop();
  server.orders = [...parcel(), orderRow({ id: 'o-late', product_id: LAMP.id, state: 'shipped', placed_on: '2026-12-21', shipped_on: '2026-12-23', shop_number: '1041' })];
  open('/ledger/orders');
  const road = await card('En camino');
  const [first] = road.getAllByRole('listitem');
  await userEvent.click(within(first as HTMLElement).getByRole('button', { name: 'Llegó' }));
  await said('Lámpara de luna: llegó hoy. En el mismo paquete: Rodillo quitapelos.');
  // The third one left another day, so it is another parcel.
  expect(server.orders.map(({ state }) => state)).toEqual(['delivered', 'delivered', 'shipped']);
  await press('Deshacer');
  await waitFor(() => { expect(server.orders.map(({ state }) => state)).toEqual(['shipped', 'shipped', 'shipped']); });
});

test('a parcel that comes back costs once', async () => {
  const server = shop();
  server.orders = parcel();
  open('/ledger/orders?open=o-lamp');
  const user = userEvent.setup();
  await user.click((await sheet(LAMP.name)).getByRole('button', { name: 'Volvió' }));
  const back = await sheet('El pedido volvió');
  await user.type(await back.findByRole('textbox', { name: /cobraron/ }), '9000');
  await user.click(back.getByRole('button', { name: /^Guardar/ }));
  await closed();
  expect(server.orders.map(({ state }) => state)).toEqual(['returned', 'returned']);
  expect(server.entries.filter(({ type }) => type === 'return_shipping')).toHaveLength(1);
  // The other product of that parcel doesn't ask for it again.
  await user.click(await screen.findByRole('link', { name: /^Ver los 2/ }));
  await user.click(await screen.findByRole('link', { name: ROLLER.name }));
  const other = await sheet('El pedido volvió');
  await other.findByText(/^Es parte de un pedido/);
  await waitFor(() => { expect(server.calls.filter(({ path }) => path === '/rest/v1/ledger_entries').length).toBeGreaterThan(0); });
  expect(other.queryByRole('textbox', { name: /cobraron/ })).toBeNull();
});

test('the shop says that no order is missing, and shows them', async () => {
  const server = shop();
  server.shopNumbers = numbers('hhhhhhhhhnhhhh');
  server.sales = [saleRow(1_046, { waits: 'product', lines: [lamp()] }), saleRow(1_045), saleRow(1_002, { day: '2026-11-30' }), saleRow(1_040, { waits: 'currency', currency: 'USD', day: '2026-12-10' })];
  open('/more/shop');
  const how = await card('No falta ningún pedido');
  expect(how.getByText('Conectada')).toBeVisible();
  const row = how.getByRole('list', { name: 'Pedidos de tu tienda, del #1037 al #1048' });
  expect(within(row).getAllByRole('listitem').map((item) => plain(item.textContent))).toEqual(['#1037', '#1038', '#1039', '#1040', '#1041', '#1042', '#1043', '#1044, no era una venta', '#1045', '#1046', '#1047', '#1048']);
  expect(how.getByText(/^Último aviso/)).toHaveTextContent(/^Último aviso: hoy, 9:40 a\.\sm\.$/);
  expect(how.getByRole('link', { name: 'Ver mis pedidos' })).toHaveAttribute('href', '/ledger/orders');
  const sales = await card('Tus ventas');
  expect(sales.getAllByRole('row').map((line) => plain(line.textContent))).toEqual(['Llegaron en diciembre3', 'Esperan tu respuesta1', 'No entraron, por ser en otra moneda1']);
  await userEvent.click(sales.getByRole('link', { name: 'Ver las de otra moneda' }));
  const others = await sheet('Ventas en otra moneda');
  expect(others.getAllByRole('listitem').map((item) => plain(item.textContent))).toEqual(['Shopify #1040En USD, del 10 de diciembre.']);
  expect((await card('Tu tienda')).text()).toContain('a-shop.myshopify.com');
});

test('one that is missing is seen in the row, and said', async () => {
  const server = shop();
  server.shopNumbers = numbers(`hhhmm${'h'.repeat(20)}`);
  open('/more/shop');
  const how = await card('Faltan 2 pedidos');
  // The row begins near the first one that is missing, not with the last twelve.
  const row = how.getByRole('list', { name: 'Pedidos de tu tienda, del #1037 al #1048' });
  expect(within(row).getAllByRole('listitem').slice(0, 4).map((item) => plain(item.textContent))).toEqual(['#1037', '#1038, no llegó', '#1039, no llegó', '#1040']);
  expect(how.text()).toContain('No llegaron #1038 y #1039, así que no están en tus cuentas.');
  expect(how.getByRole('link', { name: 'Traer el archivo' })).toHaveAttribute('href', '/ledger/import');
  expect(how.queryByText('Conectada')).toBeNull();
  expect((await card('Para que no vuelva a pasar')).getByRole('link', { name: 'Ver cómo se crean' })).toHaveAttribute('href', '/more/shop/connect/1');
  await press('No eran ventas');
  expect(await card('No falta ningún pedido')).toBeTruthy();
  expect(server.calls.find(({ path }) => path === '/rest/v1/rpc/not_sales')?.body).toEqual({ p_numbers: [1_038, 1_039] });
});

test('the orders say it too, so whoever comes from the notice finds it', async () => {
  const server = shop();
  server.shopNumbers = numbers('hmh');
  open('/ledger/orders');
  const missing = await card('Falta 1 pedido de tu tienda');
  expect(missing.text()).toContain('No llegó #1036, así que no está en tus cuentas.');
  expect(missing.getByRole('link', { name: 'Ver qué hacer' })).toHaveAttribute('href', '/more/shop');
});

test('when many are missing, the first ones are said, and how many more', async () => {
  const server = shop();
  server.shopNumbers = numbers('hmmmmmmmh');
  open('/more/shop');
  expect((await card('Faltan 7 pedidos')).text()).toContain('No llegaron #1036, #1037, #1038, #1039 y 3 más, así que');
});

test('one that may still come is not missing, and is not hidden either', async () => {
  const server = shop();
  server.shopNumbers = numbers('hhsh');
  open('/more/shop');
  const how = await card('No falta ningún pedido');
  expect(how.text()).toContain('#1037, puede estar por llegar');
  expect(how.text()).toContain('Shopify insiste hasta por 4 horas');
});

test('with one order there is nothing to compare, so nothing is promised', async () => {
  const server = shop();
  server.shopNumbers = numbers('h');
  open('/more/shop');
  const how = await card('Tu tienda está conectada');
  expect(how.text()).toContain('Con el segundo pedido, la app empieza a notar si falta alguno.');
  expect(screen.queryByText('No falta ningún pedido')).toBeNull();
});

test('a week with no notices is said, instead of that all is well', async () => {
  const server = shop();
  server.shopNumbers = numbers('hhhh');
  if (server.shop !== null) server.shop = { ...server.shop, last_at: '2026-12-16T14:00:00Z' };
  open('/more/shop');
  const how = await card('Hace 7 días que no llega ningún aviso');
  expect(how.text()).toContain('Si no has vendido, está bien.');
  expect(screen.queryByText('No falta ningún pedido')).toBeNull();
  expect(how.queryByText('Conectada')).toBeNull();
});

test('a notice with another key goes before anything else', async () => {
  const server = shop();
  server.shopNumbers = numbers('hhhh');
  if (server.shop !== null) server.shop = { ...server.shop, refused_at: at(23, 50) };
  open('/more/shop');
  const how = await card('Llegó, pero con otra clave');
  expect(how.text()).toContain('Mientras tanto, tus ventas no entran.');
  expect(how.getByRole('link', { name: 'Cambiar la clave' })).toHaveAttribute('href', '/more/shop/connect/2');
});

test('the orders say that nothing enters because of the key, so it is not found out in the accounts', async () => {
  const server = shop();
  server.shop = shopRow({ ...server.shop, refused_at: at(23, 50) });
  open('/ledger/orders');
  const stopped = await card('Revisa la conexión con tu tienda');
  expect(stopped.text()).toContain('Llegó un aviso con otra clave, y tus ventas no entran.');
  expect(stopped.getByRole('link', { name: 'Ver qué hacer' })).toHaveAttribute('href', '/more/shop');
});

test('without premium the orders say nothing of the key: nothing enters anyway', async () => {
  const server = shop();
  server.premium = false;
  server.shop = shopRow({ ...server.shop, refused_at: at(23, 50) });
  open('/ledger/orders');
  await screen.findByText(/^No tienes pedidos por entregar/);
  await waitFor(() => { expect(server.calls.some(({ path }) => path.endsWith('/has_premium'))).toBe(true); });
  expect(screen.queryByRole('heading', { name: /conexión/ })).toBeNull();
});

test.each([
  [{ last_at: at(14, 40) }, 'Hace 9 días que no llega ningún aviso.'],
  [{ refused_at: at(23, 50) }, 'Llegó un aviso con otra clave, y tus ventas no entran.'],
  [{}, 'Ya volvió a avisar.'],
])('the notice of a shop that went silent says how it is today', async (more, text) => {
  const server = shop();
  server.shop = shopRow({ ...server.shop, ...more });
  server.notices = [noticeRow({ key: 'shop-stopped:2026-12-14', kind: 'shop', day: '2026-12-22', n: 0 })];
  open('/notices');
  expect(await screen.findByRole('link', { name: 'Revisa la conexión con tu tienda' })).toHaveAttribute('href', '/more/shop');
  expect(await screen.findByText(text)).toBeInTheDocument();
});

test('the notice says what is true today', async () => {
  const server = shop();
  server.sales = [saleRow(1_046, { waits: 'product', lines: [lamp()] })];
  server.shopNumbers = numbers('hmmh');
  server.notices = [noticeRow({ key: 'shop', kind: 'shop', n: 5 })];
  open('/notices');
  const line = async () => plain((await within(await screen.findByRole('list', { name: 'Avisos' })).findByRole('listitem')).textContent);
  await waitFor(async () => { expect(await line()).toContain('5 ventas de tu tienda no están en tus cuentas1 espera tu respuesta. Faltan 2.'); });
  expect(screen.getByRole('link', { name: /^5 ventas/ })).toHaveAttribute('href', '/ledger/orders');
});

test('and that nothing is left when it was solved', async () => {
  const server = shop();
  server.notices = [noticeRow({ key: 'shop', kind: 'shop', n: 1 })];
  server.entries = [entryRow()];
  open('/notices');
  expect(await screen.findByText('Ya está todo al día.')).toBeVisible();
  expect(screen.getByRole('link', { name: '1 venta de tu tienda no está en tus cuentas' })).toHaveAttribute('href', '/more/shop');
});
