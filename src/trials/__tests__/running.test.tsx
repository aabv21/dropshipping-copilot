import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { arrive, card, open, plain } from '../../test/screen.tsx';
import { metaAdRow, metaRow, testRow } from '../../test/server.ts';
import { placed, running, spent, VACUUM, withVacuum } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };
const how = async () => (await card('¿Cómo va la prueba?')).text();

test('it says how it goes, what is spent against the limit, and each day', async () => {
  running();
  open('/radar/p-vacuum');
  expect(await how()).toContain('Va bienCada pedido te cuesta $ 18.000 en publicidad. Puedes pagar hasta $ 46.021.');
  const money = await card('¿Cuánto llevas gastado?');
  expect(money.text()).toContain('$ 126.000Límite $ 210.000Te quedan $ 84.000: unos 2 días más.');
  const days = money.getAllByRole('listitem').map(({ textContent }) => plain(textContent));
  // The two days to come are on screen, with nothing to read out.
  expect(days).toHaveLength(4);
  expect(days[1]).toContain('lunes, 21 de diciembre: 2 pedidos, $ 35.000 en publicidad');
  expect(screen.getByText('vie 25')).toBeInTheDocument();
});

test('a longer test shows all its days, and one nobody wrote is not said to be zero', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', started_on: '2026-12-10', ads_complete_to: '2026-12-12' })];
  server.entries = [spent(35_000, '2026-12-10')];
  open('/radar/p-vacuum');
  const days = (await card('¿Cuánto llevas gastado?')).getAllByRole('listitem').map(({ textContent }) => plain(textContent));
  expect(days).toHaveLength(14);
  expect(days[0]).toContain('jueves, 10 de diciembre: 0 pedidos, $ 35.000 en publicidad');
  // The person said that until the 12th nothing is missing.
  expect(days[2]).toContain('sábado, 12 de diciembre: 0 pedidos, $ 0 en publicidad');
  expect(days[3]).toContain('domingo, 13 de diciembre: 0 pedidos, sin publicidad anotada');
  expect(days[13]).toContain('miércoles, 23 de diciembre: 2 pedidos, sin publicidad anotada');
});

test('what was spent today is written once, and it is in the accounts with its product', async () => {
  const server = running();
  open('/radar/p-vacuum');
  const field = await screen.findByLabelText('¿Gastaste algo más hoy?');
  expect(await how()).toContain('Hoy ya anotaste $ 26.000.');
  await userEvent.type(field, '14.000');
  await press('Guardar');
  expect(await screen.findByText(/Anotaste \$.14\.000/)).toBeInTheDocument();
  expect(field).toHaveValue('');
  expect((await card('¿Cuánto llevas gastado?')).text()).toContain('$ 140.000');
  expect(server.entries.at(-1)).toMatchObject({ type: 'ad_spend', amount_minor: 14_000, day: '2026-12-23', product_id: VACUUM.id });
  await userEvent.type(field, '5.000');
  await press('Guardar');
  await waitFor(() => { expect(server.entries).toHaveLength(6); });
});

test('a day that was forgotten can be written later, but only one of the test', async () => {
  const server = running();
  open('/radar/p-vacuum');
  await press('Fue otro día');
  await userEvent.type(screen.getByLabelText('¿Cuánto gastaste ese día?'), '9.000');
  const day = screen.getByLabelText('Qué día');
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-19');
  await press('Guardar');
  expect(await screen.findByRole('alert')).toHaveTextContent('Elige un día desde el 20 de diciembre hasta hoy.');
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-21');
  await press('Guardar');
  await waitFor(() => { expect(server.entries.at(-1)).toMatchObject({ amount_minor: 9_000, day: '2026-12-21' }); });
});

test('with days nobody wrote it does not say that it goes well: it asks for them, one by one', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', started_on: '2026-12-14' })];
  server.orders = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'].map((day) => placed(day));
  server.entries = ['2026-12-14', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'].map((day) => spent(5_000, day));
  open('/radar/p-vacuum');
  expect(await how()).toContain('Faltan días por anotarNo has anotado la publicidad de 3 días, desde el 15 de diciembre. Sin eso no se sabe cómo va.');
  expect(await how()).not.toContain('Va bien');
  expect((await card('¿Cuánto llevas gastado?')).text()).toContain('Con lo anotado, te quedan $ 180.000.');
  expect(screen.getByLabelText('Qué día')).toHaveValue('2026-12-15');
  await userEvent.type(screen.getByLabelText('¿Cuánto gastaste ese día?'), '7.000');
  await press('Guardar');
  await waitFor(() => { expect(screen.getByLabelText('Qué día')).toHaveValue('2026-12-16'); });
  expect(server.entries.at(-1)).toMatchObject({ type: 'ad_spend', amount_minor: 7_000, day: '2026-12-15' });
  // The other two had no ads.
  await press('Ya está todo anotado');
  await waitFor(async () => { expect(await how()).toContain('Va bien'); });
  expect(screen.getByRole('heading', { name: '¿Cómo va la prueba?' })).toHaveFocus();
  expect(server.tests).toMatchObject([{ ads_complete_to: '2026-12-22' }]);
  expect((await card('¿Cuánto llevas gastado?')).text()).toContain('unos 4 días más.');
});

test('it says when the days nobody wrote may have reached the limit, as the notice that leads here', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', started_on: '2026-12-14' })];
  server.entries = [spent(35_000, '2026-12-14')];
  open('/radar/p-vacuum');
  expect(await how()).toContain('Si gastaste lo que planeabas, ya llegaste a tu límite: míralo donde pusiste los anuncios.');
});

test('on the first day it says what to do, and asks for the numbers if they are missing', async () => {
  withVacuum({ cost: null }).tests = [testRow({ started_on: '2026-12-23' })];
  open('/radar/p-vacuum');
  expect(await how()).toContain('No se sabeFaltan las cuentas de este producto');
  expect(screen.getByRole('link', { name: 'Hacer las cuentas' })).toHaveAttribute('href', '/radar/p-vacuum/check?open=numbers');
  expect(screen.getByRole('link', { name: 'Registrar un pedido' })).toHaveAttribute('href', '/ledger/orders?open=new&product=p-vacuum');
});

test('it goes badly: stopping comes first, and going on is still possible', async () => {
  const server = running({ price: 69_900, cost: 26_000, fees: 2_800, shipping: 11_000, back: 9_000, arrives: 70 });
  server.orders = [placed('2026-12-20'), placed('2026-12-21')];
  server.entries = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23'].map((day) => spent(30_000, day));
  open('/radar/p-vacuum');
  expect(await how()).toContain('Va malLlevas $ 120.000 y 2 pedidos. Cada uno te cuesta $ 60.000, y solo puedes pagar hasta');
  expect(await how()).toContain('Si paras hoy, guardas $ 90.000.');
  expect(screen.queryByLabelText('¿Gastaste algo más hoy?')).not.toBeInTheDocument();
  await press('Seguir probando');
  expect(await screen.findByLabelText('¿Gastaste algo más hoy?')).toHaveFocus();
});

test('money spent and no order at all is said as it is', async () => {
  const server = running();
  server.orders = [];
  server.entries = [spent(150_000)];
  open('/radar/p-vacuum');
  expect(await how()).toContain('Va malLlevas $ 150.000 y ningún pedido.');
});

test('at the limit it says where to turn the ads off, and waits for the person to say so', async () => {
  const server = running();
  server.entries.push(spent(84_000));
  open('/radar/p-vacuum');
  const stop = await card('Llegaste a tu límite');
  expect(stop.text()).toContain('Apaga los anuncios');
  expect(stop.getByRole('link', { name: 'Anuncios de Meta' })).toHaveAttribute('href', expect.stringContaining('facebook.com'));
  expect(stop.getByRole('link', { name: 'Anuncios de TikTok' })).toHaveAttribute('href', expect.stringContaining('tiktok.com'));
  expect((await card('¿Cuánto gastaste?')).text()).toContain('7 pedidos, a $ 30.000 cada uno.');
  await press('Ya los apagué');
  expect(await screen.findByRole('heading', { name: '¿Cómo salió la prueba?' })).toHaveFocus();
  expect(server.tests).toMatchObject([{ stopped_on: '2026-12-23' }]);
});

test('the limit can be raised, never below what is already spent', async () => {
  const server = running();
  server.entries.push(spent(84_000));
  open('/radar/p-vacuum');
  await userEvent.click(await screen.findByRole('link', { name: 'Subir mi límite' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Subir mi límite' }));
  const field = panel.getByLabelText('¿Cuánto puedes perder, como máximo?');
  await userEvent.clear(field);
  await userEvent.type(field, '210.000');
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Escribe más de $ 210.000: es lo que ya gastaste.');
  await userEvent.clear(field);
  await userEvent.type(field, '300.000');
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(await how()).toContain('Va bien');
  expect(server.tests).toMatchObject([{ loss_limit: 300_000 }]);
});

test('stopping before the limit goes through the same two steps, and can be left', async () => {
  const server = running();
  server.entries.pop();
  open('/radar/p-vacuum');
  await userEvent.click(await screen.findByRole('link', { name: 'Parar la prueba' }));
  const stop = await card('Parar la prueba');
  expect(stop.text()).toContain('Si hoy gastaste algo y no lo has anotado, hazlo antes.');
  // What is still to be written has a way to do it.
  expect(stop.getByRole('link', { name: 'Anotar un gasto' })).toHaveAttribute('href', '/ledger?open=ads&product=p-vacuum');
  await userEvent.click(stop.getByRole('link', { name: 'Seguir probando' }));
  expect(await how()).toContain('Va bien');
  expect(server.tests).toMatchObject([{ stopped_on: null }]);
});

test('how much an order may cost does not disappear when what was seen gets old', async () => {
  const server = running();
  server.seen = server.seen.map((row) => ({ ...row, day: '2026-11-20' }));
  open('/radar/p-vacuum');
  expect(await how()).toContain('Puedes pagar hasta $ 46.021.');
});

test('without the accounts nothing is said about the test', async () => {
  const server = running();
  server.online = false;
  open('/radar/p-vacuum');
  await waitFor(() => { expect(screen.getByRole('status')).toBeInTheDocument(); });
  expect(screen.queryByRole('heading', { name: '¿Cómo va la prueba?' })).not.toBeInTheDocument();
});

/** The same test with an ad that Meta tells about, and what it says of today. */
function byMeta(main_minor: number, row: Parameters<typeof metaRow>[0] = {}) {
  const server = running();
  server.premium = true;
  server.entries.pop();
  server.meta = metaRow(row);
  server.metaAds = [metaAdRow({ place: 'product', product_id: VACUUM.id })];
  server.metaPending = main_minor === 0 ? [] : [{ product_id: VACUUM.id, day: '2026-12-23', main_minor }];
  return server;
}

test('what Meta says of today counts for the limit, and is said apart', async () => {
  byMeta(26_000);
  open('/radar/p-vacuum');
  const money = (await card('¿Cuánto llevas gastado?')).text();
  expect(money).toContain('$ 126.000Límite $ 210.000');
  expect(money).toContain('De lo gastado, $ 26.000 los dice Meta, y todavía no están en tus cuentas.');
  // Nobody has to write it, and it is known how old it is.
  await waitFor(async () => { expect(await how()).toContain('Lo que gastas lo dice Meta.Leído hoy, 10:20'); });
  expect(screen.queryByLabelText(/Gastaste|gastaste/)).toBeNull();
  expect(screen.getByRole('link', { name: 'Parar la prueba' })).toBeVisible();
});

test('after midnight nobody is asked for a day that Meta has not closed yet', async () => {
  const server = byMeta(0);
  server.entries.pop();
  server.metaPending = [{ product_id: VACUUM.id, day: '2026-12-22', main_minor: 0 }, { product_id: VACUUM.id, day: '2026-12-23', main_minor: 0 }];
  open('/radar/p-vacuum');
  await waitFor(async () => { expect(await how()).toContain('Lo que gastas lo dice Meta.'); });
  expect(screen.queryByText('Faltan días por anotar')).toBeNull();
  // Nothing is said of money that nobody spent, nor that it was zero: it isn't known yet.
  const spent = (await card('¿Cuánto llevas gastado?')).text();
  expect(spent).not.toContain('los dice Meta');
  expect(spent).toContain('martes, 22 de diciembre: 2 pedidos, sin publicidad anotada');
});

test('today alone can reach the limit', async () => {
  byMeta(110_000);
  open('/radar/p-vacuum');
  expect((await card('Llegaste a tu límite')).text()).toContain('Meta');
});

test.each([
  ['the key stopped', { trouble: 'key' as const, trouble_at: '2026-12-23T16:00:00Z' }], ['nothing was read for days', { read_at: '2026-12-21T09:00:00Z' }],
])('when %s, the person writes it, and theirs takes the place of what Meta had said', async (_why, row) => {
  byMeta(5_000, row);
  open('/radar/p-vacuum');
  expect(await screen.findByLabelText('¿Cuánto gastaste hoy?')).toBeVisible();
  expect(await how()).not.toContain('ya anotaste');
});

test('a day that Meta said nothing of is still asked', async () => {
  const server = byMeta(26_000);
  server.entries.pop();
  open('/radar/p-vacuum');
  expect(await screen.findByLabelText('¿Cuánto gastaste ese día?')).toBeVisible();
  expect(screen.getByLabelText('Qué día')).toHaveValue('2026-12-22');
});
