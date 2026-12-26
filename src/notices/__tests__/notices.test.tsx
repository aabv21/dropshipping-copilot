import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, open, plain } from '../../test/screen.tsx';
import { checkRow, entryRow, fakeServer, metaAdRow, metaDayRow, metaRow, noticeRow, orderRow, testRow } from '../../test/server.ts';
import { running, spent, VACUUM } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Server = ReturnType<typeof fakeServer>;
const items = async () => within(await screen.findByRole('list', { name: 'Avisos' })).getAllByRole('listitem');
const lines = async () => (await items()).map(({ textContent }) => plain(textContent));

/** A product tested from the 1st to the 7th that left 535.000 with ten deliveries. */
function roller(server: Server) {
  server.products.push({ id: 'p-roller', name: 'Rodillo quitapelos' });
  server.checks.push(checkRow({ product_id: 'p-roller', niche: 'home', price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88 }));
  server.tests.push(testRow({ id: 't-roller', product_id: 'p-roller', started_on: '2026-12-01', stopped_on: '2026-12-07' }));
  server.entries.push(entryRow({ amount_minor: 200_000, day: '2026-12-03', product_id: 'p-roller' }));
  for (let one = 0; one < 10; one += 1) {
    const order = orderRow({ product_id: 'p-roller', amount_minor: 119_900, state: 'delivered', placed_on: '2026-12-02', shipped_on: '2026-12-03', delivered_on: '2026-12-08' });
    server.orders.push(order);
    server.entries.push(entryRow({ type: 'sale', amount_minor: 119_900, day: '2026-12-08', product_id: 'p-roller', order_id: order.id }));
  }
}

test('each notice says what happens now and leads to where it is solved', async () => {
  const server = running();
  roller(server);
  server.entries.push(spent(50_000), entryRow({ type: 'other_income', day: '2026-12-15', amount_minor: 204_000 }));
  server.orders.push(...[1, 2].map(() => orderRow({ state: 'shipped', placed_on: '2026-12-12', shipped_on: '2026-12-13' })));
  server.notices = [
    noticeRow({ key: 'limit', kind: 'limit', test_id: 'now', n: 80, created_at: '2026-12-23T09:20:00' }),
    noticeRow({ key: 'late', kind: 'late', n: 2, created_at: '2026-12-22T08:00:00' }),
    noticeRow({ key: 'done', kind: 'done', test_id: 't-roller', created_at: '2026-12-21T08:00:00' }),
    noticeRow({ key: 'week', kind: 'week', day: '2026-12-14', created_at: '2026-12-21T07:00:00' }),
  ];
  open('/notices');
  await waitFor(async () => { expect((await lines())[3]).toContain('Ganaste'); });
  expect(await lines()).toEqual([
    'Aspiradora portátil para carro: cerca de su límite$ 176.000 de $ 210.000. Decide si sigues o paras.Hoy, 9:20 a. m.',
    'Confirma 2 pedidosLlevan más de 5 días en camino. ¿Llegaron o volvieron?Martes, 22 de diciembre',
    'Rodillo quitapelos: ya puedes ver cómo salióGanó. Te dejó $ 535.000.Lunes, 21 de diciembre',
    // 204.000 came in, and 35.000 went on ads on the Sunday.
    'Semana del 14–20 de diciembreGanaste $ 169.000.Lunes, 21 de diciembre',
  ]);
  expect((await items()).map((item) => within(item).getByRole('link').getAttribute('href'))).toEqual(['/radar/p-vacuum', '/ledger/orders', '/radar/p-roller?test=t-roller', '/ledger?week=2026-12-14']);
});

test('a limit that was reached, and one that was guessed, are not said the same', async () => {
  const server = running();
  server.entries.push(spent(90_000));
  server.notices = [noticeRow({ key: 'a', kind: 'limit', test_id: 'now', n: 100 }), noticeRow({ key: 'b', kind: 'limit', test_id: 'now', n: 80, guessed: true }), noticeRow({ key: 'c', kind: 'limit', test_id: 'now', n: 100, guessed: true })];
  open('/notices');
  const [reached, near, guessed] = await lines();
  expect(reached).toContain('Aspiradora portátil para carro: llegó a su límite$ 216.000 de $ 210.000. Es hora de apagar los anuncios.');
  expect(near).toContain('Aspiradora portátil para carro: ¿cuánto llevas gastado?Había días sin anotar. Contando lo que planeaste para ellos, ya estabas cerca de tu límite.');
  expect(guessed).toContain('Había días sin anotar. Contando lo que planeaste para ellos, ya habías llegado a tu límite.');
});

test('a limit that is no longer reached says so, instead of asking to turn the ads off', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', loss_limit: 400_000 })];
  server.entries.push(spent(84_000));
  server.notices = [noticeRow({ key: 'a', kind: 'limit', test_id: 'now', n: 100 }), noticeRow({ key: 'b', kind: 'limit', test_id: 'now', n: 80, guessed: true })];
  open('/notices');
  for (const line of await lines()) {
    expect(line).toContain('Ya no es así: llevas $ 210.000 de $ 400.000.');
    expect(line).not.toContain('apagar');
  }
});

test('what was already solved says so', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', stopped_on: '2026-12-23' })];
  server.notices = [noticeRow({ key: 'limit', kind: 'limit', test_id: 'now', n: 100 }), noticeRow({ key: 'late', kind: 'late', n: 1 }), noticeRow({ key: 'done', kind: 'done', test_id: 'now' })];
  open('/notices');
  const [limit, late, done] = await lines();
  expect(limit).toContain('llegó a su límiteYa paraste esta prueba.');
  expect(late).toContain('Confirma 1 pedidoYa no queda ninguno por confirmar.');
  // An order written later can leave it waiting again.
  expect(done).toContain('ya puedes ver cómo salióAún no se sabe.');
});

test('new ones stand out until the next visit, and Home says how many there are', async () => {
  const server = running();
  server.notices = [noticeRow({ key: 'limit', kind: 'limit', test_id: 'now', n: 80 }), noticeRow({ key: 'late', kind: 'late', n: 1 }), noticeRow({ key: 'old', kind: 'late', n: 3, seen_at: '2026-12-22T09:00:00' })];
  open('/');
  await userEvent.click(await screen.findByRole('link', { name: 'Avisos 2 nuevos' }));
  const isNew = async () => (await items()).map((item) => item.querySelector('strong') !== null);
  expect(await isNew()).toEqual([true, true, false]);
  await waitFor(() => { expect(server.notices.every(({ seen_at }) => seen_at !== null)).toBe(true); });
  expect(server.notices[2]?.seen_at).toBe('2026-12-22T09:00:00');
  expect(await isNew()).toEqual([true, true, false]);

  vi.setSystemTime(new Date(2026, 11, 23, 10, 5));
  await userEvent.click(screen.getByRole('link', { name: 'Inicio' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Avisos' }));
  expect(await isNew()).toEqual([false, false, false]);
});

test('with none, it says what will be here', async () => {
  fakeServer(profile);
  open('/notices');
  expect(await screen.findByText(/^Aún no hay avisos\. Aquí verás cuando/)).toBeVisible();
  expect(screen.queryByRole('list', { name: 'Avisos' })).toBeNull();
});

test('each person chooses what they are told', async () => {
  const server = fakeServer(profile);
  open('/notices');
  await userEvent.click(await screen.findByRole('link', { name: 'Elegir qué me avisa' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Qué me avisa' }));
  expect(panel.getAllByRole('checkbox').map((one) => [plain(one.closest('label')?.textContent), (one as HTMLInputElement).checked])).toEqual([
    ['Una prueba cerca de su límite', true], ['Pedidos que se demoran', true], ['Ventas de mi tienda que no están en mis cuentas, o que dejan de llegar', true], ['Cuando Meta deja de decir lo que gasto, o algo de allá espera mi respuesta', true], ['Ya se puede ver cómo salió una prueba', true], ['Cómo me fue en la semana', false],
  ]);
  await userEvent.click(panel.getByLabelText('Pedidos que se demoran'));
  await userEvent.click(panel.getByLabelText('Cómo me fue en la semana'));
  server.online = false;
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(await panel.findByRole('alert')).toBeVisible();
  server.online = true;
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
  expect(server.profile).toMatchObject({ notify_limit: true, notify_late: false, notify_done: true, notify_week: true });
});

test('a test waiting for its orders promises a notice only to who wants it', async () => {
  const server = running();
  server.tests = [testRow({ id: 'now', stopped_on: '2026-12-23' })];
  open(`/radar/${VACUUM.id}`);
  expect(await screen.findByText(/Te avisamos cuando se sepa\./)).toBeVisible();
});

test('nor to who turned it off', async () => {
  const server = running();
  server.profile.notify_done = false;
  server.tests = [testRow({ id: 'now', stopped_on: '2026-12-23' })];
  open(`/radar/${VACUUM.id}`);
  await screen.findByText(/^Se sabe con/);
  expect(screen.queryByText(/Te avisamos/)).toBeNull();
});

const META = ['meta_account', 'meta_key', 'meta_ends', 'meta_quiet', 'meta_apart', 'meta_ads'].map((kind) => noticeRow({ key: kind, kind, day: kind === 'meta_ends' ? '2026-12-29' : '2026-12-23', n: kind === 'meta_ads' || kind === 'meta_apart' ? 2 : null }));

test('what Meta leaves for the person says what to do while it is so', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.meta = metaRow({ trouble: 'account', trouble_at: '2026-12-23T08:00:00Z', key_ends_on: '2026-12-29', read_at: '2026-12-20T15:00:00Z' });
  server.metaAds = [metaAdRow({ meta_ad: '1' })];
  server.metaDays = [metaDayRow({ meta_ad: '1' })];
  server.metaApart = [{ product_id: null, day: '2026-12-20', meta_minor: 9_000, noted_minor: 5_000 }];
  server.notices = META.filter(({ kind }) => kind !== 'meta_key');
  open('/notices');
  await waitFor(async () => { expect((await lines()).join(' ')).toMatch(/Di con cuál.*ese gasto/); });
  expect((await lines()).map((line) => line?.split('Hoy,')[0])).toEqual([
    'Meta detuvo tu cuenta publicitariaTus anuncios no están saliendo. Casi siempre es un pago pendiente, y se arregla allá.',
    'Tu clave de Meta se acaba el 29 de diciembrePon otra antes, para que no falten días.',
    'Hace días que no llega lo que gastas en MetaToca «Traer ahora», y te dice por qué.',
    'Meta dice más de lo que anotasteDi con cuál te quedas. En tus cuentas está lo tuyo.',
    '2 anuncios no dicen de qué producto sonMientras no lo digas, ese gasto no está en tus cuentas.',
  ]);
  expect((await items()).map((item) => within(item).getByRole('link').getAttribute('href'))).toEqual(Array.from({ length: 5 }, () => '/more/meta'));
});

test.each([
  ['a key that works', metaRow(), ['Ya funciona otra vez.', 'Ya funciona otra vez.', 'Ya pusiste otra.', 'Ya volvió a llegar.', 'Ya lo dijiste.', 'Ya no espera ninguno.']],
  ['nothing connected', null, Array.from({ length: 6 }, () => 'Ya no está conectada.')],
])('with %s, what Meta had left is said to be over', async (_what, meta, said) => {
  const server = fakeServer(profile);
  server.premium = true;
  server.meta = meta;
  server.notices = META;
  open('/notices');
  await waitFor(async () => { expect((await lines()).every((line) => line?.includes('Ya '))).toBe(true); });
  const found = await lines();
  said.forEach((text, index) => { expect(found[index]).toContain(text); });
});
