import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { EntryRow } from '../../ledger/useEntries.ts';
import type { OrderRow } from '../../orders/useOrders.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { entryRow, orderRow, testRow } from '../../test/server.ts';
import { VACUUM, withVacuum } from '../../test/vacuum.ts';
import type { TestRow } from '../useTests.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };
const cost = (type: EntryRow['type'], amount_minor: number, day = '2026-12-05') => entryRow({ type, amount_minor, day, product_id: VACUUM.id });
const times = <T,>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index));
const order = (state: OrderRow['state'], row: Partial<OrderRow> = {}) => orderRow({
  product_id: VACUUM.id, amount_minor: 119_900, state, placed_on: '2026-12-04', shipped_on: '2026-12-05',
  delivered_on: state === 'delivered' ? '2026-12-09' : null, returned_on: state === 'returned' ? '2026-12-11' : null, ...row,
});

/** A test from the 1st to the 7th, with so many orders of each kind and what was written of it. */
function finished([arrived, back, road]: [number, number, number], entries: EntryRow[], test: Partial<TestRow> = {}, check = {}) {
  const server = withVacuum(check);
  server.tests = [testRow({ id: 'then', started_on: '2026-12-01', stopped_on: '2026-12-07', ...test })];
  server.orders = [...times(arrived, () => order('delivered')), ...times(back, () => order('returned')), ...times(road, () => order('shipped'))];
  server.entries = [...server.orders.filter(({ state }) => state === 'delivered').map(({ id }) => entryRow({ type: 'sale', amount_minor: 119_900, day: '2026-12-09', product_id: VACUUM.id, order_id: id })), ...entries];
  return server;
}
const COSTS = [cost('product_cost', 270_000), cost('shipping', 164_000), cost('return_shipping', 9_000), cost('payment_fee', 48_000), cost('ad_spend', 210_000)];

test('with orders on their way it waits, and says for how many', async () => {
  const server = finished([7, 1, 4], COSTS);
  open('/radar/p-vacuum');
  const went = await card('¿Cómo salió la prueba?');
  expect(went.text()).toContain('Aún no se sabeFaltan 3 pedidos por llegar o volver.');
  expect(went.getByRole('link', { name: 'Revisar pedidos' })).toHaveAttribute('href', '/ledger/orders');
  const where = await card('¿Dónde van los 12 pedidos?');
  expect(where.text()).toContain('Llegaron7Volvieron1En camino4');
  expect(where.text()).toContain('Se sabe con 11 de 12, o el 6 de enero.');
  await press('Me equivoqué, sigue en marcha');
  expect(await screen.findByRole('heading', { name: 'Llegaste a tu límite' })).toBeInTheDocument();
  expect(server.tests).toMatchObject([{ stopped_on: null }]);
});

test('it won: what it left, and money of its own only if the person says so', async () => {
  const server = finished([10, 1, 1], [...COSTS, entryRow({ amount_minor: 90_000, day: '2026-12-15', product_id: VACUUM.id })]);
  open('/radar/p-vacuum');
  const won = await card('La prueba te dejó');
  expect(won.text()).toContain('$ 498.000Ganó con 10 pedidos entregados de 12.');
  expect(won.text()).toContain('Propuesta: hasta $ 498.000 al mes en publicidad. Es lo que te dejó la prueba, así que el primer mes no sale de tu bolsillo.');
  expect(won.text()).toContain('Te quedó$ 498.000');
  expect(server.tests).toMatchObject([{ own_budget: null }]);
  await press('Usar esa cifra');
  await waitFor(() => { expect(won.text()).toContain('Tiene su propio dinero: hasta $ 498.000 al mes'); });
  expect(won.text()).toContain('Este mes lleva $ 90.000.');
  await press('Cambiar la cifra');
  const field = screen.getByLabelText('¿Cuánto puede gastar al mes en publicidad?');
  await userEvent.clear(field);
  await userEvent.type(field, '300.000');
  await press('Guardar esa cifra');
  await waitFor(() => { expect(won.text()).toContain('hasta $ 300.000 al mes'); });
  expect(server.tests).toMatchObject([{ own_budget: 300_000 }]);
});

test('it won with a purchase that seems to be missing: it says so, and proposes only what would be left with it', async () => {
  finished([10, 1, 1], [cost('product_cost', 189_000), ...COSTS.slice(1)]);
  open('/radar/p-vacuum');
  const won = await card('La prueba te dejó');
  expect(won.text()).toContain('$ 579.000Ganó con 10 pedidos entregados de 12.');
  expect(won.text()).toContain('Anotaste $ 81.000 menos de lo que dicen las cuentas de este producto: producto. Si te falta anotar algo, te quedaron $ 498.000.');
  expect(won.text()).toContain('Propuesta: hasta $ 498.000 al mes en publicidad. Es lo que te quedaría con lo que parece faltar');
  expect(won.getByRole('link', { name: 'Anotar un gasto' })).toHaveAttribute('href', '/ledger?open=new');
});

test('when what seems to be missing would have taken it all, it does not say that it won', async () => {
  finished([10, 1, 1], [cost('product_cost', 189_000), ...COSTS.slice(1, 4), cost('ad_spend', 740_000)], { ads_complete_to: '2026-12-07' });
  open('/radar/p-vacuum');
  const went = await card('¿Cómo salió la prueba?');
  expect(went.text()).toContain('No se sabeAnotaste $ 81.000 menos de lo que dicen las cuentas de este producto: producto. Si te falta anotar algo, perdiste $ 32.000.');
  expect(went.getByRole('link', { name: 'Anotar un gasto' })).toBeInTheDocument();
});

test('it lost: how much, whether it stayed within the limit, and why the person thinks so', async () => {
  const server = finished([2, 1, 0], [cost('product_cost', 54_000), cost('shipping', 43_800), cost('return_shipping', 9_000), cost('payment_fee', 9_600), cost('ad_spend', 200_000)]);
  open('/radar/p-vacuum');
  const lost = await card('La prueba perdió');
  expect(lost.text()).toContain('$ 76.600No funcionó con 2 pedidos entregados de 3.');
  expect(lost.text()).toContain('Se quedó dentro de tu límite de $ 210.000.');
  expect(lost.text()).toContain('En publicidad se fueron $ 200.000, para 3 pedidos.');

  const why = await card('¿Qué crees que falló?');
  await press('Guardar');
  expect(await why.findByRole('alert')).toHaveTextContent('Elige una razón.');
  await userEvent.click(why.getByRole('radio', { name: 'A quién se lo mostré' }));
  await userEvent.type(why.getByLabelText('¿Algo más? (opcional)'), 'Muy amplio');
  await press('Guardar');
  await waitFor(() => { expect(why.text()).toContain('Dijiste: A quién se lo mostré. Muy amplio'); });
  expect(server.tests).toMatchObject([{ reason: 'audience', reason_note: 'Muy amplio' }]);
  await press('Cambiar la razón');
  expect(why.getByRole('radio', { name: 'A quién se lo mostré' })).toBeChecked();
});

test('a reason that arrives after the page is open, from another device or a slow copy, is not asked again', async () => {
  const server = finished([2, 1, 0], [cost('product_cost', 54_000), cost('shipping', 43_800), cost('return_shipping', 9_000), cost('payment_fee', 9_600), cost('ad_spend', 200_000)]);
  open('/radar/p-vacuum');
  const why = await card('¿Qué crees que falló?');
  expect(why.getByRole('button', { name: 'Guardar' })).toBeVisible();
  server.tests = server.tests.map((one) => ({ ...one, reason: 'audience', reason_note: 'Muy amplio' }));
  vi.setSystemTime(new Date(2026, 11, 23, 10, 5));
  act(() => { window.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(() => { expect(why.text()).toContain('Dijiste: A quién se lo mostré. Muy amplio'); });
  await press('Cambiar la razón');
  expect(why.getByRole('radio', { name: 'A quién se lo mostré' })).toBeChecked();
  expect(why.getByLabelText('¿Algo más? (opcional)')).toHaveValue('Muy amplio');
});

test('with few deliveries it can be luck, and it can be tested again', async () => {
  finished([6, 0, 0], [cost('product_cost', 162_000), cost('shipping', 87_600), cost('payment_fee', 28_800), cost('ad_spend', 210_000)]);
  open('/radar/p-vacuum');
  const went = await card('¿Cómo salió la prueba?');
  expect(went.text()).toContain('No se sabeTe dejó $ 231.000, pero con 6 entregas puede ser suerte. Hacen falta 10.');
  await userEvent.click(went.getByRole('link', { name: 'Probar otra vez' }));
  expect(await screen.findByRole('dialog', { name: 'Empezar una prueba' })).toBeInTheDocument();
});

test('with no ads written it does not say that it won: it asks for them', async () => {
  const server = finished([12, 0, 0], []);
  open('/radar/p-vacuum');
  const went = await card('¿Cómo salió la prueba?');
  expect(went.text()).toContain('No se sabeNo has anotado la publicidad de 7 días, desde el 1 de diciembre. Sin eso no se sabe cómo salió.');
  expect(screen.queryByText(/Propuesta/)).not.toBeInTheDocument();
  expect(went.getByLabelText('Qué día')).toHaveValue('2026-12-01');
  await userEvent.type(went.getByLabelText('¿Cuánto gastaste ese día?'), '100.000');
  await userEvent.click(went.getByRole('button', { name: 'Guardar' }));
  // With what was planned for the other six, it still left money.
  expect(await screen.findByRole('heading', { name: 'La prueba te dejó' })).toHaveFocus();
  expect((await card('La prueba te dejó')).text()).toContain('$ 782.000Ganó');
  expect((await card('La prueba te dejó')).text()).toContain('No has anotado la publicidad de 6 días, desde el 2 de diciembre.');
  expect(server.entries.at(-1)).toMatchObject({ type: 'ad_spend', day: '2026-12-01', product_id: VACUUM.id });
});

test('one that had no ads can say so', async () => {
  const server = finished([12, 0, 0], []);
  open('/radar/p-vacuum');
  await press('Ya está todo anotado');
  expect(await screen.findByRole('heading', { name: 'La prueba te dejó' })).toHaveFocus();
  expect(server.tests).toMatchObject([{ ads_complete_to: '2026-12-07' }]);
});

test('costs nobody wrote are taken from the numbers of the product, and it says which', async () => {
  finished([10, 1, 1], [cost('ad_spend', 210_000)]);
  open('/radar/p-vacuum');
  const won = await card('La prueba te dejó');
  expect(won.text()).toContain('$ 486.800');
  expect(won.text()).toContain('No anotaste todo en esos días: producto, envíos y devoluciones y comisiones. Lo que falta sale de las cuentas de este producto.');
});

test('with neither, it does not say that it won', async () => {
  finished([10, 1, 1], [cost('ad_spend', 210_000)], {}, { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null });
  open('/radar/p-vacuum');
  const went = await card('¿Cómo salió la prueba?');
  expect(went.text()).toContain('No se sabeSin las cuentas de este producto no se sabe si está todo lo que te costó: producto, envíos y devoluciones y comisiones.');
  expect(went.getByRole('link', { name: 'Hacer las cuentas' })).toHaveAttribute('href', '/radar/p-vacuum/check?open=numbers');
});

test('one stopped by mistake today can go on, and one with nothing written says so', async () => {
  const server = finished([0, 0, 0], [], { started_on: '2026-12-22', stopped_on: '2026-12-23' });
  open('/radar/p-vacuum');
  expect((await card('¿Cómo salió la prueba?')).text()).toContain('No anotaste pedidos ni publicidad en esos días.');
  await press('Me equivoqué, sigue en marcha');
  expect(await screen.findByRole('heading', { name: '¿Cómo va la prueba?' })).toBeInTheDocument();
  expect(server.tests).toMatchObject([{ stopped_on: null, reason: null, own_budget: null }]);
});

test('an older test is still there, and the last one goes first', async () => {
  const server = finished([2, 1, 0], [cost('ad_spend', 200_000)]);
  server.tests.unshift(testRow({ id: 'now' }));
  const router = open('/radar/p-vacuum?test=then');
  expect(await screen.findByRole('heading', { name: 'La prueba perdió' })).toBeInTheDocument();
  await router.navigate('/radar/p-vacuum');
  expect(await screen.findByRole('heading', { name: '¿Cómo va la prueba?' })).toBeInTheDocument();
});

test('when nothing was left and nothing was lost, it says so', async () => {
  finished([1, 0, 0], [cost('product_cost', 27_000), cost('shipping', 14_000), cost('payment_fee', 8_900), cost('ad_spend', 70_000)], { ads_complete_to: '2026-12-07' });
  open('/radar/p-vacuum');
  expect((await card('¿Cómo salió la prueba?')).text()).toContain('No ganaste ni perdiste. Con eso no se sabe si este producto funciona.');
});
