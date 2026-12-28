import 'fake-indexeddb/auto';

import { onlineManager } from '@tanstack/react-query';
import { persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { dayOf, daysOf } from '../../i18n/dates.ts';
import { clearCache, createUserCache } from '../../lib/offlineCache.ts';
import { aroundMonth } from '../../numbers/period.ts';
import { profile } from '../../test/profile.ts';
import { signInOnDevice } from '../../test/session.ts';
import { App } from '../App.tsx';
import { routes } from '../routes.tsx';

/** What Home read the last time, as it stays on the device. */
async function leaveCopy(readAt: Date) {
  const { client, persistOptions } = createUserCache('user-a');
  const month = dayOf(new Date()).slice(0, 7);
  const around = aroundMonth(month);
  const { from, to } = daysOf(month);
  for (const key of [['entries', around.from, around.to], ['entries', 'pending'], ['orders', from, to], ['orders', 'open'], ['time', from, to], ['tests']]) client.setQueryData(key, [], { updatedAt: readAt.getTime() });
  client.setQueryData(['profile'], profile, { updatedAt: readAt.getTime() });
  await persistQueryClientSave({ queryClient: client, ...persistOptions });
}

beforeEach(async () => {
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a');
  // A network that never answers: nothing on screen may depend on it.
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)));
  await leaveCopy(new Date(2026, 11, 22, 9, 5));
});
afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const open = (path = '/') => render(<App router={createMemoryRouter(routes, { initialEntries: [path] })} />);

test('with no connection it opens on the last data read, and says from when', async () => {
  onlineManager.setOnline(false);
  open();
  expect(await screen.findByText('3 pruebas')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(/Sin conexión.*22 de dic.*9:05/);
});

test('opened with the connection already gone, it says so even if the data is minutes old', async () => {
  await leaveCopy(new Date());
  const device = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  open();
  expect(await screen.findByText('3 pruebas')).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Sin conexión');
  device.mockRestore();
});

test('on a wifi with no way out it does not pretend the data is fresh', async () => {
  open();
  expect(await screen.findByText('3 pruebas')).toBeVisible();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 4_200)); });
  expect(screen.getByRole('status')).toHaveTextContent(/No pudimos leer lo último.*22 de dic.*9:05/);
});

test('what another person left on this device is not shown', async () => {
  signInOnDevice('user-b');
  onlineManager.setOnline(false);
  open();
  expect(await screen.findByText(/^Sin conexión/)).toBeVisible();
  expect(screen.queryByText('3 pruebas')).not.toBeInTheDocument();
});

test('the menu has the five places and marks where you are', async () => {
  open('/ledger');
  const menu = await screen.findByRole('navigation', { name: 'Secciones' });
  expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(['Inicio', 'Radar', 'Cámara', 'Cuentas', 'Más']);
  expect(within(menu).getByRole('link', { current: 'page' })).toHaveTextContent('Cuentas');
});

test('the first thing the keyboard reaches is the way past the menu', async () => {
  open();
  await screen.findByRole('navigation');
  await userEvent.tab();
  expect(document.activeElement).toHaveTextContent('Saltar al contenido');
  expect(document.activeElement).toHaveAttribute('href', `#${screen.getByRole('main').id}`);
});

test('moving to another place takes the focus to its content', async () => {
  open();
  await userEvent.click(await screen.findByRole('link', { name: 'Radar' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Radar' })).toBeVisible();
  expect(screen.getByRole('main')).toHaveFocus();
});

test('an address that does not exist offers the way back', async () => {
  open('/nowhere');
  expect(await screen.findByRole('link', { name: 'Ir al inicio' })).toHaveAttribute('href', '/');
});
