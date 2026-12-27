import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { clearCache } from '../../lib/offlineCache.ts';
import { BRUSH, CABLES, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function numbers() {
  const server = fakeServer(profile);
  server.products = [BRUSH, CABLES];
  Object.assign(server, december());
  return server;
}
const panel = async () => within(await screen.findByRole('dialog', { name: 'Registrar tiempo' }));
const closed = () => waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
const at = (hour: number, minute: number, day = 23) => { vi.setSystemTime(new Date(2026, 11, day, hour, minute)); };

test('time typed by hand says what each hour leaves', async () => {
  const server = numbers();
  open('/ledger/numbers');
  expect((await card('¿Gané?')).text()).toContain('Ganancia por horaNo has registrado tiempo.');
  await userEvent.click(screen.getByRole('link', { name: 'Registrar tiempo' }));
  const form = await panel();
  await userEvent.selectOptions(form.getByLabelText('Producto'), BRUSH.name);
  await userEvent.type(form.getByLabelText('Horas'), '1');
  await userEvent.type(form.getByLabelText('Minutos'), '30');
  await userEvent.click(form.getByRole('button', { name: 'Guardar tiempo' }));
  await closed();
  expect(server.time).toMatchObject([{ minutes: 90, day: '2026-12-23', product_id: BRUSH.id }]);
  await waitFor(async () => { expect((await card('¿Gané?')).text()).toContain('Ganancia por hora$ 208.667Registraste 1 h 30 min.'); });
});

test('Home has the same figure, and leads to the same panel', async () => {
  numbers().time.push({ id: 't-1', product_id: null, day: '2026-12-10', minutes: 840 });
  open('/');
  expect((await card('¿Vale la pena tu tiempo?')).text()).toContain('Ganancia por hora$ 22.357Registraste 14 h.');
  await userEvent.click(screen.getByRole('link', { name: 'Registrar tiempo' }));
  expect(await screen.findByRole('dialog', { name: 'Registrar tiempo' })).toBeVisible();
});

test('the timer goes on with the app closed, and saves the time on the day it started', async () => {
  const server = numbers();
  at(23, 40, 22);
  open('/ledger/numbers?open=time');
  let form = await panel();
  await form.findByRole('option', { name: CABLES.name });
  await userEvent.selectOptions(form.getByLabelText('Producto'), CABLES.name);
  await userEvent.click(form.getByRole('button', { name: 'Empezar a contar' }));
  expect(form.getByRole('timer')).toHaveTextContent('0:00');

  cleanup();
  at(0, 22, 23);
  open('/ledger/numbers');
  await userEvent.click(await screen.findByRole('link', { name: /^Contando desde las 11:40/ }));
  form = await panel();
  expect(form.getByRole('timer')).toHaveTextContent('0:42');
  await waitFor(() => { expect(form.getByLabelText('Producto')).toHaveValue(CABLES.id); });
  await userEvent.click(form.getByRole('button', { name: 'Parar y guardar' }));
  await closed();
  expect(server.time).toMatchObject([{ minutes: 42, day: '2026-12-22', product_id: CABLES.id }]);
  expect(await screen.findByRole('link', { name: 'Registrar tiempo' })).toBeVisible();
});

test('a timer forgotten for more than a day is not saved as work', async () => {
  const server = numbers();
  at(9, 0, 21);
  open('/ledger/numbers?open=time');
  await userEvent.click((await panel()).getByRole('button', { name: 'Empezar a contar' }));
  cleanup();
  at(10, 0, 23);
  open('/ledger/numbers?open=time');
  const form = await panel();
  expect(form.getByText('Lleva más de 24 horas contando. Descártalo y escribe cuánto trabajaste.')).toBeVisible();
  expect(form.queryByRole('button', { name: 'Parar y guardar' })).not.toBeInTheDocument();
  await userEvent.click(form.getByRole('button', { name: 'Descartar' }));
  await userEvent.click(form.getByRole('button', { name: 'Sí, descartar' }));
  expect(form.getByRole('button', { name: 'Empezar a contar' })).toBeVisible();
  expect(server.time).toEqual([]);
});

test('leaving the timer as it is gives the focus back to its button', async () => {
  numbers();
  open('/ledger/numbers?open=time');
  const form = await panel();
  await userEvent.click(form.getByRole('button', { name: 'Empezar a contar' }));
  expect(form.getByRole('button', { name: 'Parar y guardar' })).toHaveFocus();
  await userEvent.click(form.getByRole('button', { name: 'Descartar' }));
  await userEvent.click(form.getByRole('button', { name: 'No, dejarlo' }));
  expect(form.getByRole('button', { name: 'Descartar' })).toHaveFocus();
});

test('a timer that could not be saved keeps its time', async () => {
  const server = numbers();
  open('/ledger/numbers?open=time');
  const form = await panel();
  await userEvent.click(form.getByRole('button', { name: 'Empezar a contar' }));
  at(10, 30);
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Parar y guardar' }));
  expect(await form.findByRole('alert')).toHaveTextContent(/no sabemos si se guardó/);
  at(10, 50);
  await userEvent.click(form.getByRole('button', { name: 'Parar y guardar' }));
  await closed();
  expect(server.time.map(({ minutes }) => minutes)).toEqual([30]);
});

test('no time, or more than a day, is asked again', async () => {
  const server = numbers();
  open('/ledger/numbers?open=time');
  const form = await panel();
  const save = () => userEvent.click(form.getByRole('button', { name: 'Guardar tiempo' }));
  await save();
  expect(form.getByRole('alert')).toHaveTextContent('Escribe entre 1 minuto y 24 horas.');
  expect(form.getByLabelText('Horas')).toHaveFocus();
  await userEvent.type(form.getByLabelText('Horas'), '25');
  await save();
  expect(form.getByRole('alert')).toBeVisible();
  await userEvent.clear(form.getByLabelText('Horas'));
  await userEvent.type(form.getByLabelText('Horas'), '1,5');
  await save();
  expect(form.getByRole('alert')).toBeVisible();
  expect(server.time).toEqual([]);
});

test('a lost answer and another tap leave one record, and a change in between is told', async () => {
  const server = numbers();
  open('/ledger/numbers?open=time');
  const form = await panel();
  await userEvent.type(form.getByLabelText('Horas'), '2');
  server.loseAnswer = true;
  const save = () => userEvent.click(form.getByRole('button', { name: 'Guardar tiempo' }));
  await save();
  expect(await form.findByRole('alert')).toHaveTextContent(/no sabemos si se guardó/);
  await userEvent.type(form.getByLabelText('Minutos'), '15');
  await save();
  expect(await form.findByText('Tu primer intento sí se guardó, con lo que habías escrito antes. Está en la lista de abajo: bórralo si no es correcto.')).toBeVisible();
  await userEvent.clear(form.getByLabelText('Minutos'));
  await save();
  await closed();
  expect(server.time.map(({ minutes }) => minutes)).toEqual([120]);
});

test('what was recorded can be deleted, after asking', async () => {
  const server = numbers();
  server.time = [{ id: 't-1', product_id: BRUSH.id, day: '2026-12-10', minutes: 90 }, { id: 't-2', product_id: null, day: '2026-12-22', minutes: 600 }, { id: 't-3', product_id: null, day: '2026-11-22', minutes: 60 }];
  open('/ledger/numbers?open=time');
  const form = await panel();
  const recorded = within(await form.findByRole('list', { name: 'Lo que registraste en diciembre' }));
  expect(recorded.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual(['22 de diciembre10 hBorrar', '10 de diciembre, Cepillo de vapor1 h 30 minBorrar']);
  await userEvent.click(recorded.getByRole('button', { name: 'Borrar 10 h del 22 de diciembre' }));
  expect(server.time).toHaveLength(3);
  await userEvent.click(recorded.getByRole('button', { name: 'Sí, borrar' }));
  await waitFor(() => { expect(recorded.getAllByRole('listitem')).toHaveLength(1); });
  expect(server.time.map(({ id }) => id)).toEqual(['t-1', 't-3']);
});

test('signing out leaves no timer for the next person', async () => {
  numbers();
  open('/ledger/numbers?open=time');
  await userEvent.click((await panel()).getByRole('button', { name: 'Empezar a contar' }));
  expect(localStorage.getItem('timer')).not.toBeNull();
  await clearCache();
  expect(localStorage.getItem('timer')).toBeNull();
});

test('with no order finished, it says how long but not what an hour leaves', async () => {
  const server = fakeServer(profile);
  server.entries = [entryRow({ amount_minor: 60_000 })];
  server.time = [{ id: 't-1', product_id: null, day: '2026-12-20', minutes: 120 }];
  open('/ledger/numbers');
  expect((await card('Qué falta para medir')).text()).toContain('Ganancia por horaRegistraste 2 h. Falta el primer pedido entregado.');
});

test('in a month with nothing recorded, time can still be, and the screen goes to its month', async () => {
  const server = fakeServer(profile);
  const router = open('/ledger/numbers?month=2026-10');
  await userEvent.click(await screen.findByRole('link', { name: 'Registrar tiempo' }));
  const form = await panel();
  await userEvent.selectOptions(form.getByLabelText('Producto'), 'Agregar un producto…');
  await userEvent.click(form.getByRole('button', { name: 'Empezar a contar' }));
  await userEvent.click(form.getByRole('button', { name: 'Parar y guardar' }));
  expect(await form.findByRole('alert')).toHaveTextContent('Escribe el nombre del producto.');
  await userEvent.type(form.getByLabelText('Nombre del producto'), 'Faja');
  await userEvent.click(form.getByRole('button', { name: 'Parar y guardar' }));
  await closed();
  expect(server.products).toMatchObject([{ name: 'Faja' }]);
  expect(server.time).toMatchObject([{ minutes: 1, product_id: server.products[0]?.id }]);
  expect(router.state.location.search).toBe('?month=2026-12');
});

test('a record that could not be deleted is still there, and it says so', async () => {
  const server = numbers();
  server.time = [{ id: 't-1', product_id: null, day: '2026-12-10', minutes: 90 }];
  open('/ledger/numbers?open=time');
  const recorded = within(await screen.findByRole('list', { name: 'Lo que registraste en diciembre' }));
  await userEvent.click(recorded.getByRole('button', { name: /^Borrar/ }));
  server.online = false;
  await userEvent.click(recorded.getByRole('button', { name: 'Sí, borrar' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo borrar.');
  expect(server.time).toHaveLength(1);
});
