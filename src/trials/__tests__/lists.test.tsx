import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, entryRow, orderRow, testRow } from '../../test/server.ts';
import { placed, running, spent, VACUUM, withVacuum } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Server = ReturnType<typeof running>;
/** A product whose test ended on the 7th: with ten deliveries it left `left`, and with none it lost what was spent on ads. */
function ended(server: Server, id: string, name: string, how: 'won' | 'lost' | 'unsure', verdict = 'test') {
  server.products.push({ id, name });
  server.checks.push(checkRow({ product_id: id, niche: 'car', price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88 }));
  server.tests.push(testRow({ id: `t-${id}`, product_id: id, started_on: '2026-12-01', stopped_on: '2026-12-07', verdict }));
  server.entries.push(entryRow({ amount_minor: how === 'unsure' ? 50_000 : 200_000, day: '2026-12-03', product_id: id }));
  if (how !== 'won') return;
  for (let one = 0; one < 10; one += 1) {
    const order = orderRow({ product_id: id, amount_minor: 119_900, state: 'delivered', placed_on: '2026-12-02', shipped_on: '2026-12-03', delivered_on: '2026-12-08' });
    server.orders.push(order);
    server.entries.push(entryRow({ type: 'sale', amount_minor: 119_900, day: '2026-12-08', product_id: id, order_id: order.id }));
  }
}
const lines = async (name: string) => (await card(name)).getAllByRole('listitem').map(({ textContent }) => plain(textContent));

test('the radar has a list for the tests, with how each one goes and how the others went', async () => {
  const server = running();
  ended(server, 'p-roller', 'Rodillo quitapelos', 'won');
  ended(server, 'p-cables', 'Organizador de cables', 'lost');
  ended(server, 'p-steam', 'Cepillo de vapor', 'unsure');
  server.products.push({ id: 'p-lamp', name: 'Lámpara de luna' });
  server.checks.push(checkRow({ product_id: 'p-lamp', niche: 'home' }));
  server.tests.push(testRow({ id: 't-lamp', product_id: 'p-lamp', started_on: '2026-12-10', stopped_on: '2026-12-16' }));
  server.orders.push(...['delivered', 'delivered', 'returned', 'shipped', 'shipped'].map((state) => orderRow({
    product_id: 'p-lamp', state: state as 'shipped', placed_on: '2026-12-12', shipped_on: '2026-12-13', delivered_on: state === 'delivered' ? '2026-12-18' : null, returned_on: state === 'returned' ? '2026-12-18' : null,
  })));
  open('/radar');
  await userEvent.click(await screen.findByRole('link', { name: 'En prueba (2)' }));
  const now = await lines('Ahora');
  expect(now[0]).toBe('Aspiradora portátil para carroVa bienLímite $ 210.000$ 126.000 de $ 210.000. 7 pedidos, a $ 18.000 cada uno.');
  expect(now[1]).toContain('Lámpara de lunaEsperando entregas');
  expect(now[1]).toContain('3 de 5 pedidos ya llegaron o volvieron. Faltan 2 para saber.');
  // Not the newest one of the product, which may be another.
  expect(screen.getByRole('link', { name: 'Lámpara de luna' })).toHaveAttribute('href', '/radar/p-lamp?test=t-lamp');

  const over = await lines('Terminadas');
  expect(over).toEqual([
    'Rodillo quitapelosGanó$ 535.000', 'Organizador de cablesNo funcionó-$ 200.000', 'Cepillo de vaporNo se sabe-$ 50.000',
  ]);
  expect((await card('Terminadas')).text()).toContain('Con menos de 10 pruebas terminadas es pronto para decir cuánto acierta la app.');
  await userEvent.click(screen.getByRole('link', { name: 'Rodillo quitapelos' }));
  expect(await screen.findByRole('heading', { name: 'La prueba te dejó' })).toBeVisible();
});

test('what needs an answer first goes first', async () => {
  const server = running();
  for (const [id, name, ads] of [['p-limit', 'Luz solar', 210_000], ['p-bad', 'Soporte magnético', 150_000]] as const) {
    server.products.push({ id, name });
    server.checks.push(checkRow({ ...server.checks[0], product_id: id }));
    server.tests.push(testRow({ id: `t-${id}`, product_id: id, started_on: '2026-12-15' }));
    server.entries.push(entryRow({ amount_minor: ads, day: '2026-12-16', product_id: id }));
  }
  open('/radar?list=tests');
  expect((await card('Ahora')).getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(['Luz solar', 'Soporte magnético', VACUUM.name]);
});

test('a product with a test is not one more to go for', async () => {
  const server = running();
  server.products.push({ id: 'p-new', name: 'Lámpara de luna' });
  server.checks.push(checkRow({ product_id: 'p-new', niche: 'home' }));
  open('/radar');
  expect(await screen.findByRole('link', { name: 'Tus productos (1)' })).toHaveAttribute('aria-current', 'page');
  const yours = await card('Tus productos');
  expect(yours.getByRole('link', { name: 'Lámpara de luna' })).toBeVisible();
  expect(yours.queryByRole('link', { name: VACUUM.name })).not.toBeInTheDocument();
});

test('how often the app is right counts only the tests it advised, once ten have ended', async () => {
  const server = running();
  for (let one = 0; one < 10; one += 1) ended(server, `p-${String(one)}`, `Producto ${String(one)}`, one < 7 ? 'won' : 'lost');
  ended(server, 'p-other', 'Contra el consejo', 'lost', 'wait');
  ended(server, 'p-luck', 'Sin saber', 'unsure');
  open('/radar?list=tests');
  await waitFor(async () => { expect((await card('Terminadas')).text()).toContain('De las 10 que la app aconsejó y ya se sabe cómo salieron, ganaron 7.'); });
});

test('Home has the tests under way, and what they may still spend is set aside', async () => {
  running();
  open('/');
  const yours = await card('Tus pruebas');
  expect(yours.text()).toContain('Va bien');
  expect(yours.getByRole('link', { name: 'Anotar lo de hoy: Aspiradora portátil para carro' })).toHaveAttribute('href', '/radar/p-vacuum');
  const budget = await card('Presupuesto de pruebas');
  expect(budget.text()).toContain('Este mes te alcanza para 2 pruebas más.');
  expect(budget.text()).toContain('Ya gastado en publicidad-$ 126.000');
  expect(budget.text()).toContain('Apartado para la prueba en marcha-$ 84.000');
  expect(budget.text()).toContain('Libre$ 480.000');
  expect([...document.querySelectorAll<HTMLElement>('.tests > span')].map(({ className, style }) => [className, style.flexGrow])).toEqual([['spent', '126000'], ['kept-aside', '84000'], ['', '210000'], ['', '210000'], ['spare', '60000']]);
});

test('Home asks for the days nobody wrote before anything that is going well', async () => {
  const server = running();
  server.entries.shift();
  open('/');
  const yours = await card('Tus pruebas');
  expect(yours.text()).toContain('Faltan días por anotar');
  expect(yours.getByRole('link', { name: 'Anotar los días que faltan: Aspiradora portátil para carro' })).toHaveAttribute('href', '/radar/p-vacuum');
});

test('on the first day of a first test, Home is about that test and not about where to start', async () => {
  withVacuum().tests = [testRow({ started_on: '2026-12-23' })];
  open('/');
  expect((await card('Tus pruebas')).text()).toContain('$ 0 de $ 210.000. Todavía no hay pedidos.');
  expect(screen.queryByRole('heading', { name: 'Empieza por un producto' })).not.toBeInTheDocument();
});

test('what a winner spends with its own money is not taken from the money for tests', async () => {
  const server = withVacuum();
  server.tests = [testRow({ started_on: '2026-12-01', stopped_on: '2026-12-05', own_budget: 400_000 })];
  server.orders = [placed('2026-12-02', { state: 'delivered', shipped_on: '2026-12-03', delivered_on: '2026-12-06' })];
  server.entries = [spent(100_000, '2026-12-02'), spent(300_000, '2026-12-15')];
  open('/');
  const budget = await card('Presupuesto de pruebas');
  expect(budget.text()).toContain('Ya gastado en publicidad-$ 100.000');
  expect(budget.text()).toContain('Libre$ 590.000');
  expect(budget.text()).toContain('Además, este mes van $ 300.000 en publicidad de productos que ya tienen su propio dinero.');
  expect(screen.queryByRole('heading', { name: 'Tus pruebas' })).not.toBeInTheDocument();
});

test('the products to go for now count what the running tests hold', async () => {
  const server = running();
  server.profile.monthly_test_budget = 400_000;
  server.products.push({ id: 'p-two', name: 'Organizador' });
  server.checks.push(checkRow({ ...server.checks[0], product_id: 'p-two' }));
  server.seen.push(...server.seen.map((row) => ({ ...row, product_id: 'p-two' })));
  open('/radar');
  // 400.000, less 126.000 spent and 84.000 held, leaves 190.000: not enough for another.
  expect(plain((await screen.findByText(/Este mes no alcanza/)).textContent)).toContain('Este mes no alcanza para otra prueba: te quedan $ 190.000');
  expect(screen.queryByText('Para ti ahora')).not.toBeInTheDocument();
});

test('starting one with more than what is left of the month says so, and lets the person decide', async () => {
  const server = running();
  server.profile.monthly_test_budget = 400_000;
  server.products.push({ id: 'p-two', name: 'Organizador' });
  server.checks.push(checkRow({ ...server.checks[0], product_id: 'p-two' }));
  server.seen.push(...server.seen.map((row) => ({ ...row, product_id: 'p-two' })));
  open('/radar/p-two?open=start');
  const start = within(await screen.findByRole('dialog', { name: 'Empezar una prueba' }));
  expect(plain((await start.findByText(/Este mes te quedan/)).textContent)).toBe('Este mes te quedan $ 190.000 para pruebas. Con este límite te puedes pasar.');
  await userEvent.click(start.getByRole('button', { name: 'Empezar la prueba' }));
  await waitFor(() => { expect(server.tests).toHaveLength(2); });
});
