import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Profile } from '../../profile/useProfile.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, entryRow, fakeServer, orderRow, seenRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const PRINTER = { id: 'p-printer', name: 'Mini impresora térmica' };
/** What one order of it costs, with 7 of every 10 arriving. */
const COSTS = { price: 99_900, cost: 33_000, fees: 4_000, shipping: 14_600, back: 9_000, arrives: 70 };

/** Someone who already looked at everything about a product with a good score. */
function looked(check: Parameters<typeof checkRow>[0] = {}, prices = { low: 79_900, high: 139_900 }) {
  const server = fakeServer(profile);
  server.products = [PRINTER];
  server.checks = [checkRow({
    product_id: PRINTER.id, name_there: 'Mini thermal printer', niche: 'electronics',
    q_video: 'yes', q_home: 'yes', q_price: 'unknown', q_big: 'no', q_parts: 'yes', q_permit: 'no', q_brand: 'no', ...check,
  })];
  server.seen = [
    { source: 'trends_origin', country: 'US', trend: 'up' }, { source: 'trends_here', country: 'CO', trend: 'none' }, { source: 'amazon', country: 'US', rank: 'best' },
    { source: 'tiktok', country: 'US', found: false }, { source: 'offers_here', country: 'CO', offers: 22, ...prices }, { source: 'ads_here', country: 'CO', ads: 5 },
  ].map((row) => seenRow({ product_id: PRINTER.id, day: '2026-12-22', ...row }));
  return server;
}
/** Twenty finished orders since October, 18 of them delivered, and what ads cost. */
function sold(server: ReturnType<typeof looked>, ads: number) {
  server.orders = Array.from({ length: 20 }, (_, index) => orderRow(index < 18
    ? { id: `o-${String(index)}`, state: 'delivered', placed_on: '2026-11-20', shipped_on: '2026-11-21', delivered_on: '2026-11-25' }
    : { id: `o-${String(index)}`, state: 'returned', placed_on: '2026-11-20', shipped_on: '2026-11-21', returned_on: '2026-11-28' }));
  server.entries = [entryRow({ type: 'ad_spend', day: '2026-11-19', amount_minor: ads, main_minor: ads })];
}

const answer = async () => (await card('¿Vale la pena probarlo?')).text();
const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };
async function openNumbers(name: string) {
  await userEvent.click(await screen.findByRole('link', { name }));
  const panel = await screen.findByRole('dialog', { name: 'Las cuentas de este producto' });
  const type = async (label: string, text: string) => {
    await userEvent.clear(within(panel).getByLabelText(label));
    if (text !== '') await userEvent.type(within(panel).getByLabelText(label), text);
  };
  return { ...within(panel), type, text: () => plain(panel.textContent) };
}

test('the answer changes while the numbers are typed, and saving them changes the page', async () => {
  const server = looked();
  open('/radar/p-printer');
  expect(await answer()).toContain('Falta saber cuánto te costaría');
  const panel = await openNumbers('Hacer las cuentas');
  expect(panel.text()).toContain('Aquí viste entre $ 79.900 y $ 139.900');
  await panel.type('A cuánto lo vendes', '119.900');
  expect(panel.text()).toContain('Escribe el precio, el envío, la devolución y las comisiones');
  await panel.type('Enviarlo', '14.600');
  await panel.type('Si lo devuelven', '9.000');
  await panel.type('Comisiones', '4.800');
  expect(panel.text()).toContain('Te sirve si lo consigues hasta en$ 29.500');

  await panel.type('Cuánto te cuesta', '27.000');
  expect(panel.text()).toContain('Pruébalo');
  expect(panel.text()).toContain('$ 17.985');
  expect(panel.text()).toContain('si gastas hasta $ 45.401 en publicidad');
  // What an ads page calls cost per purchase counts the orders that never arrive too.
  expect(panel.text()).toContain('son hasta $ 31.780');
  await press('Guardar las cuentas');

  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(await answer()).toContain('Pruébalo');
  expect((await card('¿Cuánto te deja?')).text()).toContain('$ 17.985');
  expect(server.checks).toMatchObject([{ price: 119_900, cost: 27_000, shipping: 14_600, back: 9_000, fees: 4_800, arrives: 70, resells: true }]);
});

test.each<[Profile['experience'], RegExp[], RegExp[]]>([
  ['starting', [/Lo que le pagas al proveedor por uno\. Por ejemplo, \$ 25\.000/, /Por ejemplo, \$ 16\.000/, /cuando vuelve sin venderse/, /En pesos, no en porcentaje/], []],
  ['some_sales', [/cuando vuelve sin venderse/, /En pesos, no en porcentaje/], [/Lo que le pagas al proveedor/, /\$ 16\.000/]],
  ['experienced', [/Si no lo sabes, déjalo vacío/], [/Lo que le pagas al proveedor/, /\$ 16\.000/, /cuando vuelve sin venderse/, /En pesos, no en porcentaje/]],
])('someone who said "%s" has explained what was promised', async (experience, there, missing) => {
  const server = looked();
  Object.assign(server.profile, { experience });
  open('/radar/p-printer');
  const panel = await openNumbers('Hacer las cuentas');
  for (const text of there) expect(panel.text()).toMatch(text);
  for (const text of missing) expect(panel.text()).not.toMatch(text);
});

test('when the numbers do not work it says what would have to change', async () => {
  looked(COSTS);
  open('/radar/p-printer');
  expect(await answer()).toContain('Espera');
  const money = await card('¿Qué tendría que cambiar?');
  expect(money.text()).toContain('Te sirve si lo consigues hasta en $ 20.500, o si lo vendes a $ 127.900.');
  expect(money.text()).toContain('Te queda$ 2.507');
  expect(money.text()).toContain('Supusiste que llegan 7 de cada 10 pedidos.');
  // 25% of the price is 24,975 per order, and the bar says 35,679 per sale: why they differ is said.
  expect(money.text()).toContain('Para publicidad reservamos el 25% del precio por cada pedido. Como no todos llegan, son $ 35.679 por cada venta.');
  expect(money.text()).toContain('El precio más alto que viste aquí es $ 139.900');
});

test('when no cost would do, it does not suggest one', async () => {
  looked({ ...COSTS, price: 49_900, fees: 2_000 });
  open('/radar/p-printer');
  const text = (await card('¿Qué tendría que cambiar?')).text();
  expect(text).toMatch(/^¿Qué tendría que cambiar\?A \$ 49\.900 no alcanza, por barato que lo consigas\. Te sirve si lo vendes a \$ [\d.]+\./);
  expect(text).not.toContain('hasta en');
  // Losing isn't keeping.
  expect(text).toContain('Pierdes$ ');
  expect(text).not.toContain('Te queda');
});

test('with no cost it never says to test it, nor counts it as free', async () => {
  looked({ ...COSTS, price: 54_900, cost: null, fees: 2_196 }, { low: 49_900, high: 89_900 });
  open('/radar/p-printer');
  expect(await answer()).toContain('Espera');
  const text = (await card('¿Qué tendría que cambiar?')).text();
  expect(text).toContain('A $ 54.900 no alcanza, por barato que lo consigas. Te sirve si lo vendes a $ 55.900.');
  expect(text).not.toContain('Producto');
  expect(text).not.toContain('Te queda');
});

test('someone who already sells uses their own figures, and it says so', async () => {
  const server = looked({ ...COSTS, cost: 40_000 });
  sold(server, 320_000);
  open('/radar/p-printer');
  // With 9 of every 10 arriving it still needs more than the 24,975 set aside for ads. With the 16,000 they really spend, it works.
  expect(await answer()).toContain('Pruébalo');
  const money = (await card('¿Cuánto te deja?')).text();
  expect(money).toContain('De tus pedidos llegan 9 de cada 10');
  expect(money).toContain('Hoy gastas $ 16.000 por pedido');
  const panel = await openNumbers('Cambiar mis cuentas');
  expect(panel.queryByRole('group', { name: /De cada 10 pedidos/ })).not.toBeInTheDocument();
  expect(panel.text()).toContain('De tus pedidos llegan 9 de cada 10');
});

test('ads that were hardly recorded are not taken for cheap ads', async () => {
  const server = looked({ ...COSTS, cost: 40_000 });
  sold(server, 10_000);
  open('/radar/p-printer');
  expect(await answer()).toContain('Espera');
  const text = (await card('¿Qué tendría que cambiar?')).text();
  expect(text).toContain('De tus pedidos llegan 9 de cada 10');
  expect(text).toContain('Para publicidad reservamos el 25% del precio por cada pedido.');
});

test('a few orders say more about luck than about the business, so they are not used', async () => {
  const server = looked(COSTS);
  sold(server, 320_000);
  server.orders.pop();
  open('/radar/p-printer');
  expect(await answer()).toContain('Espera');
  expect((await card('¿Qué tendría que cambiar?')).text()).toContain('Supusiste que llegan 7 de cada 10');
});

test('what the last product cost to send comes already filled in, and says where it is from', async () => {
  const server = looked();
  server.products.push({ id: 'p-lamp', name: 'Lámpara de luna' });
  server.checks.push(checkRow({ product_id: 'p-lamp', ...COSTS, price: 100_000, fees: 4_000, arrives: 80 }));
  open('/radar/p-printer');
  const panel = await openNumbers('Hacer las cuentas');
  expect(panel.getByLabelText('Enviarlo')).toHaveValue('14.600');
  expect(panel.getByLabelText('Si lo devuelven')).toHaveValue('9.000');
  expect(panel.getByRole('radio', { name: '8, con optimismo' })).toBeChecked();
  expect(panel.getAllByText('Como en Lámpara de luna')).toHaveLength(2);
  // A percentage, so it follows the price.
  await panel.type('A cuánto lo vendes', '50.000');
  expect(panel.getByLabelText('Comisiones')).toHaveValue('2.000');
  expect(panel.getByText('El 4% del precio, como en Lámpara de luna')).toBeVisible();
  expect(server.checks[0]).toMatchObject({ price: null, shipping: null });
});

test('what was not known of the last product is not known of this one either', async () => {
  const server = looked();
  server.products.push({ id: 'p-lamp', name: 'Lámpara de luna' });
  server.checks.push(checkRow({ product_id: 'p-lamp', ...COSTS, fees: null, back: null }));
  open('/radar/p-printer');
  const panel = await openNumbers('Hacer las cuentas');
  await panel.type('A cuánto lo vendes', '119.900');
  expect(panel.getByLabelText('Comisiones')).toHaveValue('');
  expect(panel.getByLabelText('Si lo devuelven')).toHaveValue('');
  expect(panel.getAllByText(/como en Lámpara de luna/i)).toHaveLength(1);
  expect(panel.text()).toContain('Escribe el precio, el envío, la devolución y las comisiones');
});

test('a share with decimals is written the way each language does', async () => {
  const server = looked();
  server.products.push({ id: 'p-lamp', name: 'Lámpara de luna' });
  server.checks.push(checkRow({ product_id: 'p-lamp', ...COSTS, price: 100_000, fees: 3_500 }));
  open('/radar/p-printer');
  const panel = await openNumbers('Hacer las cuentas');
  expect(panel.getByText('El 3,5% del precio, como en Lámpara de luna')).toBeVisible();
});

test('what cannot be read is said beside its field, and what is not known stays unknown', async () => {
  const server = looked();
  open('/radar/p-printer');
  const panel = await openNumbers('Hacer las cuentas');
  await panel.type('A cuánto lo vendes', '99.9');
  await press('Guardar las cuentas');
  expect(panel.getByLabelText('A cuánto lo vendes')).toHaveFocus();
  expect(panel.getByRole('alert')).toBeVisible();
  expect(server.checks).toMatchObject([{ price: null }]);

  await panel.type('A cuánto lo vendes', '99.900');
  await userEvent.click(panel.getByRole('radio', { name: 'Otro' }));
  await panel.type('De cada 100, cuántos llegan', '145');
  await press('Guardar las cuentas');
  expect(panel.getByLabelText('De cada 100, cuántos llegan')).toHaveFocus();
  await panel.type('De cada 100, cuántos llegan', '45');
  await userEvent.click(panel.getByRole('checkbox', { name: 'Lo que devuelven lo puedo vender otra vez' }));
  await press('Guardar las cuentas');
  await waitFor(() => { expect(server.checks).toMatchObject([{ price: 99_900, cost: null, shipping: null, arrives: 45, resells: false }]); });
});

test('the message for the supplier is ready, can be changed, and nobody sends it but the person', async () => {
  const user = userEvent.setup();
  looked();
  open('/radar/p-printer');
  await user.click(await screen.findByRole('link', { name: 'Mensaje al proveedor' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Mensaje para el proveedor' }));
  const text = panel.getByLabelText<HTMLTextAreaElement>('Puedes cambiarlo antes de enviarlo');
  expect(text.value).toContain('Mini impresora térmica');
  expect(text.value).not.toContain('registro sanitario');
  await user.type(text, ' Soy Ana.');
  await user.click(panel.getByRole('button', { name: 'Copiar el mensaje' }));
  expect(await panel.findByRole('status')).toHaveTextContent('Copiado');
  await expect(navigator.clipboard.readText()).resolves.toMatch(/Soy Ana\.$/);
  const link = panel.getByRole('link', { name: 'Abrir en WhatsApp' });
  expect(new URL(link.getAttribute('href') ?? '').searchParams.get('text')).toBe(text.value);
  expect(panel.getByRole('link', { name: 'AliExpress' })).toHaveAttribute('href', expect.stringContaining('Mini%20thermal%20printer'));

  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('not allowed'));
  await user.click(panel.getByRole('button', { name: 'Copiar el mensaje' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('No se pudo copiar');
});

test('a permit is settled by the person, and can be taken back', async () => {
  const server = looked({ q_permit: 'yes' });
  open('/radar/p-printer');
  expect(await answer()).toContain('Espera');
  const permit = await card('Averigua si necesita permiso');
  expect(permit.getByRole('link', { name: 'Buscar el registro' })).toHaveAttribute('href', 'https://www.invima.gov.co/consulta-registros-sanitarios');
  await press('Ya lo confirmé');
  await waitFor(async () => { expect(await answer()).toContain('Promete'); });
  expect(screen.getByRole('heading', { name: '¿Vale la pena probarlo?' })).toHaveFocus();
  expect(server.checks).toMatchObject([{ permit: 'confirmed' }]);
  expect(screen.getByText('Confirmaste que tiene el permiso.')).toBeVisible();
  await press('Deshacer');
  await waitFor(async () => { expect(await answer()).toContain('Espera'); });
  expect(server.checks).toMatchObject([{ permit: null }]);
});

test('a product that loses money shows its account at the highest price seen', async () => {
  looked({ ...COSTS, price: 29_925, cost: 14_000, fees: 1_200 }, { low: 29_900, high: 39_900 });
  open('/radar/p-printer');
  expect(await answer()).toContain('Perderías $ 414 en cada venta');
  const account = await card('¿Por qué no da?');
  const row = (name: string) => plain(account.getByRole('row', { name: (said) => said.startsWith(name) }).textContent);
  expect(row('Vendiéndolo al precio más alto que viste')).toContain('$ 39.900');
  expect(row('Envíos y devoluciones')).toContain('$ 24.714');
  expect(row('Pierdes en cada venta')).toContain('$ 414');
  expect(account.text()).toMatch(/busca productos que aquí se vendan a más de \$ [\d.]+/);
});

test('one that loses money even for free says so', async () => {
  looked({ ...COSTS, price: 19_900, cost: null, fees: 800 }, { low: 15_900, high: 19_900 });
  open('/radar/p-printer');
  expect(await answer()).toContain('Aunque te lo regalaran, perderías');
  // What isn't known has no amount.
  expect((await card('¿Por qué no da?')).queryByRole('row', { name: /^Producto/ })).not.toBeInTheDocument();
});
