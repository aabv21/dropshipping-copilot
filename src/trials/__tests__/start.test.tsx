import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { arrive, card, open, plain } from '../../test/screen.tsx';
import { testRow } from '../../test/server.ts';
import { VACUUM, withVacuum } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };
const follow = async (name: string) => { await userEvent.click(await screen.findByRole('link', { name })); };
async function panel(name: string) {
  const dialog = await screen.findByRole('dialog', { name });
  const type = async (label: string, text: string) => {
    await userEvent.clear(within(dialog).getByLabelText(label));
    await userEvent.type(within(dialog).getByLabelText(label), text);
  };
  return { ...within(dialog), type, text: () => plain(dialog.textContent) };
}
const LIMIT = '¿Cuánto puedes perder, como máximo?';
const DAILY = '¿Cuánto gastarás al día?';

test('a product worth testing starts with the limit of the budget, and says what an order may cost', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum');
  await follow('Ya tengo anuncios');
  const start = await panel('Empezar una prueba');
  expect(start.getByLabelText(LIMIT)).toHaveValue('210.000');
  expect(start.getByLabelText(DAILY)).toHaveValue('35.000');
  expect(start.text()).toContain('Te alcanza para 6 días.');
  expect(start.text()).toContain('Cada pedido te puede costar hasta$ 46.021');
  expect(start.text()).toContain('Los anuncios los apagas tú');
  await start.type(DAILY, '70.000');
  expect(start.text()).toContain('Te alcanza para 3 días.');
  await press('Empezar la prueba');

  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect((await card('¿Cómo va la prueba?')).text()).toContain('Aún es pronto');
  expect(server.tests).toMatchObject([{ product_id: VACUUM.id, loss_limit: 210_000, daily: 70_000, started_on: '2026-12-23', stopped_on: null, verdict: 'test' }]);
});

test('a limit that does not pay for one order says so before starting, and can be used all the same', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  const start = await panel('Empezar una prueba');
  expect(start.text()).not.toContain('tu límite no paga');
  await start.type(LIMIT, '30.000');
  await start.type(DAILY, '5.000');
  expect(start.text()).toContain('Si cada pedido te cuesta eso, tu límite no paga ni uno.');
  await press('Empezar la prueba');
  await waitFor(() => { expect(server.tests).toMatchObject([{ loss_limit: 30_000 }]); });
});

test('so little a day that the test would take over a year is not a test', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  const start = await panel('Empezar una prueba');
  await start.type(DAILY, '100');
  await press('Empezar la prueba');
  expect(start.text()).toContain('Así tardaría más de un año. Escribe al menos $ 576.');
  expect(server.tests).toEqual([]);
  await start.type(DAILY, '576');
  await press('Empezar la prueba');
  await waitFor(() => { expect(server.tests).toMatchObject([{ daily: 576 }]); });
});

test('what the app said, and what it was based on, goes with the test', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  await press('Empezar la prueba');
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  const { body } = server.calls.find(({ method, path }) => method === 'POST' && path === '/rest/v1/product_tests') ?? {};
  expect(body).toMatchObject({ snapshot: { verdict: 'test', evidence: 'strong', costs: { price: 119_900, cost: 27_000 }, answers: { video: 'yes' } } });
  const { snapshot } = body as { snapshot: { score: unknown; seen: { source: string; day: string }[] } };
  expect(snapshot.score).toBeGreaterThan(64);
  expect(snapshot.seen.map(({ source }) => source).sort()).toEqual(['ads_here', 'amazon', 'offers_here', 'tiktok', 'trends_here', 'trends_origin']);
  expect(JSON.stringify(snapshot).length).toBeLessThan(2_000);
});

test('a product the app does not advise asks to be sure, and says why', async () => {
  const server = withVacuum({ cost: 60_000 });
  open('/radar/p-vacuum');
  await follow('Probarlo de todas formas');
  const start = await panel('Empezar una prueba');
  expect(start.text()).toContain('La app aconseja esperar.');
  expect(start.text()).toContain('con las cuentas de hoy no te queda lo suficiente');
  await press('Empezar la prueba');
  expect(start.getByRole('alert')).toHaveTextContent('Marca que quieres probarlo de todas formas.');
  expect(server.tests).toEqual([]);
  await userEvent.click(start.getByRole('switch', { name: 'Quiero probarlo de todas formas' }));
  await press('Empezar la prueba');
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  expect(server.tests).toMatchObject([{ verdict: 'wait' }]);
});

test('without its numbers it says what is missing instead of a figure', async () => {
  withVacuum({ cost: null });
  open('/radar/p-vacuum?open=start');
  const start = await panel('Empezar una prueba');
  expect(start.text()).toContain('Sin las cuentas de este producto no sabemos cuánto te puede costar cada pedido.');
  expect(start.text()).not.toContain('Cada pedido te puede costar hasta');
});

test('an amount that makes no sense is not saved', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  const start = await panel('Empezar una prueba');
  await start.type(LIMIT, '1.5');
  await press('Empezar la prueba');
  expect(start.getByLabelText(LIMIT)).toHaveFocus();
  await start.type(LIMIT, '100.000');
  await start.type(DAILY, '150.000');
  await press('Empezar la prueba');
  expect(start.getByLabelText(DAILY)).toHaveFocus();
  expect(start.text()).toContain('Escribe $ 100.000 o menos: es tu límite.');
  expect(server.tests).toEqual([]);
});

test('saving again after a lost answer leaves one test, and nothing is tried without a connection', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  const start = await panel('Empezar una prueba');
  await start.type(DAILY, '30.000');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await press('Empezar la prueba');
  expect(await start.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  vi.restoreAllMocks();
  server.loseAnswer = true;
  await press('Empezar la prueba');
  await waitFor(() => { expect(start.getByRole('alert')).toHaveTextContent('No llegó la respuesta'); });
  await press('Empezar la prueba');
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  expect(server.tests).toMatchObject([{ daily: 30_000 }]);
});

test('one already running, perhaps from another device, is not started twice', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=start');
  await screen.findByRole('dialog');
  server.tests = [testRow()];
  await press('Empezar la prueba');
  expect(await screen.findByRole('heading', { name: '¿Cómo va la prueba?' })).toBeInTheDocument();
  expect(server.tests).toHaveLength(1);
});

test('while one runs there is no way to start another, and the check is one tap away', async () => {
  withVacuum().tests = [testRow()];
  open('/radar/p-vacuum');
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  await follow('La revisión');
  const worth = await card('¿Vale la pena probarlo?');
  expect(worth.text()).toContain('Pruébalo');
  expect(screen.queryByRole('link', { name: 'Empezar otra prueba' })).not.toBeInTheDocument();
  await follow('La prueba');
  expect(await screen.findByRole('heading', { name: '¿Cómo va la prueba?' })).toBeInTheDocument();
});

test('a product put aside is not tested', async () => {
  withVacuum({ dismissed_on: '2026-12-20', dismissed_why: 'like' });
  open('/radar/p-vacuum?open=start');
  await screen.findByRole('heading', { name: '¿Vale la pena probarlo?' });
  expect(screen.queryByRole('link', { name: /anuncios$/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('"this is not right" keeps what the person says, with what the app was saying', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum');
  await follow('Esto no me cuadra');
  const wrong = await panel('Esto no me cuadra');
  expect(wrong.text()).toContain('en qué se equivocó con Aspiradora portátil para carro');
  await press('Guardar');
  expect(wrong.getByRole('alert')).toHaveTextContent('Elige qué está mal.');
  await userEvent.click(wrong.getByRole('radio', { name: 'Aquí no se vende' }));
  await wrong.type('¿Qué debería saber? (opcional)', 'Aquí la mayoría lava el carro en un lavadero.');
  server.loseAnswer = true;
  await press('Guardar');
  await waitFor(() => { expect(wrong.getByRole('alert')).toHaveTextContent('No llegó la respuesta'); });
  await press('Guardar');
  expect(await wrong.findByText(/Quedó guardado/)).toHaveFocus();
  expect(server.corrections).toMatchObject([{ product_id: VACUUM.id, about: 'not_here', note: 'Aquí la mayoría lava el carro en un lavadero.', snapshot: { verdict: 'test' } }]);
});
