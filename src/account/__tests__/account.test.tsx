import 'fake-indexeddb/auto';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { keys } from 'idb-keyval';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { App } from '../../app/App.tsx';
import { routes } from '../../app/routes.tsx';
import { clearCache } from '../../lib/offlineCache.ts';
import { AUTH_STORAGE_KEY } from '../../lib/storedSession.ts';
import { profile } from '../../test/profile.ts';
import { fakeServer } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';

const files: { name: string; content: Blob }[] = [];

beforeEach(async () => {
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
  files.length = 0;
  let last = new Blob();
  URL.createObjectURL = (blob) => { last = blob as Blob; return 'blob:file'; };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) { files.push({ name: this.download, content: last }); });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = () => render(<App router={createMemoryRouter(routes, { initialEntries: ['/more'] })} />);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const deletions = (server: ReturnType<typeof fakeServer>) => server.calls.filter(({ path }) => path.endsWith('/delete_my_account')).length;
async function openDeletion() {
  open();
  await userEvent.click(await screen.findByRole('link', { name: 'Eliminar mi cuenta' }));
  return within(await screen.findByRole('dialog', { name: 'Eliminar mi cuenta' }));
}

test('the data comes down as one file that says what it is and when', async () => {
  fakeServer(profile);
  open();
  await press('Descargar mis datos');
  await waitFor(() => { expect(files).toHaveLength(1); });
  expect(files[0]?.name).toMatch(/^dropshipping-copilot-\d{4}-\d{2}-\d{2}\.json$/);
  expect(JSON.parse(await files[0]?.content.text() ?? '')).toMatchObject({ email: 'user-a@example.com', data: { profiles: [{ display_name: 'Ana' }] } });
});

test('the file has the day of the person, also late at night', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 31, 22, 50) });
  fakeServer(profile);
  open();
  await press('Descargar mis datos');
  await waitFor(() => { expect(files[0]?.name).toBe('dropshipping-copilot-2026-12-31.json'); });
});

test('without connection there is no file, and it says why', async () => {
  const server = fakeServer(profile);
  open();
  await screen.findByRole('button', { name: 'Descargar mis datos' });
  server.online = false;
  await press('Descargar mis datos');
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
  expect(files).toEqual([]);
});

test('nothing is deleted until the word is typed, and the field says so', async () => {
  const server = fakeServer(profile);
  const sheet = await openDeletion();
  expect(sheet.getByText(/No se puede deshacer, y para volver necesitarás una invitación nueva/)).toBeVisible();
  expect(sheet.getByRole('button', { name: 'Descargar mis datos antes' })).toBeVisible();
  await userEvent.type(sheet.getByLabelText('Escribe ELIMINAR para confirmar'), 'elimina');
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  const word = sheet.getByLabelText('Escribe ELIMINAR para confirmar');
  expect(word).toHaveAccessibleDescription(/Escribe la palabra ELIMINAR/);
  expect(word).toHaveFocus();
  expect(deletions(server)).toBe(0);
});

test('once deleted, nothing stays on the device and the entrance confirms it', async () => {
  const server = fakeServer(profile);
  const sheet = await openDeletion();
  await userEvent.type(sheet.getByLabelText('Escribe ELIMINAR para confirmar'), ' eliminar ');
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Entra con tu correo' })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('Tu cuenta y tus datos se eliminaron.');
  expect(deletions(server)).toBe(1);
  await waitFor(async () => {
    expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
    expect(await keys()).toEqual([]);
  });
});

test('someone who signed in a while ago confirms with a code first', async () => {
  const server = fakeServer(profile);
  server.signedInLongAgo = true;
  const sheet = await openDeletion();
  await userEvent.type(sheet.getByLabelText('Escribe ELIMINAR para confirmar'), 'ELIMINAR');
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  const code = await sheet.findByLabelText('Código de 6 números');
  expect(code).toHaveFocus();
  expect(sheet.getByText('user-a@example.com')).toBeVisible();

  await userEvent.type(code, '000000');
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  await waitFor(() => { expect(code).toHaveAccessibleDescription(/Ese código no es correcto/); });
  expect(deletions(server)).toBe(1);

  await userEvent.clear(code);
  await userEvent.type(code, '123 456');
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Entra con tu correo' })).toBeVisible();
  expect(deletions(server)).toBe(2);
});

test('without connection nothing is deleted, and the account can be kept', async () => {
  const server = fakeServer(profile);
  const sheet = await openDeletion();
  await userEvent.type(sheet.getByLabelText('Escribe ELIMINAR para confirmar'), 'ELIMINAR');
  server.online = false;
  await userEvent.click(sheet.getByRole('button', { name: 'Eliminar mi cuenta' }));
  expect(await sheet.findByRole('alert')).toHaveTextContent('No hay conexión');
  await userEvent.click(sheet.getByRole('button', { name: 'Conservar mi cuenta' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(localStorage.getItem(AUTH_STORAGE_KEY)).not.toBeNull();
});
