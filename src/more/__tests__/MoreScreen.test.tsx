import 'fake-indexeddb/auto';

import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { App } from '../../app/App.tsx';
import { routes } from '../../app/routes.tsx';
import { clearCache } from '../../lib/offlineCache.ts';
import { profile } from '../../test/profile.ts';
import { fakeServer } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';

beforeEach(async () => {
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  localStorage.setItem('theme', 'system');
  localStorage.setItem('palette', 'blue');
  for (const setting of ['theme', 'palette']) document.documentElement.removeAttribute(`data-${setting}`);
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function open(path = '/more') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} />);
  return router;
}
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const follow = async (name: string) => userEvent.click(await screen.findByRole('link', { name }));

test('everything of the person is on one page', async () => {
  fakeServer({ ...profile, sells_on: ['social', 'whatsapp'], niches_liked: ['pets', 'home', 'kitchen'], niches_never: [] });
  open();
  const value = async (name: string) => (await screen.findByRole('rowheader', { name })).nextElementSibling?.textContent;
  expect(await value('Nombre')).toBe('Ana');
  expect(await value('Por dónde vendes')).toBe('WhatsApp y redes sociales');
  expect(await value('Me gusta vender')).toBe('Hogar, cocina y mascotas');
  expect(await value('Nunca quiero vender')).toBe('Sin definir');
  expect(await value('Presupuesto del mes')).toBe('$\u00a0690.000');
  expect(screen.getByText('user-a@example.com')).toBeVisible();
});

test('the language and the appearance change at once, survive a reload and reach the account', async () => {
  const server = fakeServer(profile);
  open();
  await userEvent.click(await screen.findByLabelText('English'));
  expect(screen.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  await userEvent.click(screen.getByLabelText('Dark'));
  await userEvent.click(screen.getByLabelText('Violet'));
  expect(document.documentElement.dataset).toMatchObject({ theme: 'dark', palette: 'violet' });
  await waitFor(() => { expect(server.profile).toMatchObject({ language: 'en', theme: 'dark', palette: 'violet' }); });

  cleanup();
  open();
  expect(await screen.findByLabelText('English')).toBeChecked();
  expect(screen.getByLabelText('Dark')).toBeChecked();
  expect(screen.getByLabelText('Violet')).toBeChecked();
});

test('there are five colors to choose from', async () => {
  fakeServer(profile);
  open();
  const colors = within(await screen.findByRole('group', { name: 'Color' })).getAllByRole('radio');
  expect(colors.map((color) => color.closest('label')?.textContent)).toEqual(['Azul', 'Naranja', 'Verde', 'Violeta', 'Rosa']);
  expect(screen.getByLabelText('Azul')).toBeChecked();
});

test('a device where nobody has chosen takes the language, the appearance and the color of the account', async () => {
  localStorage.removeItem('locale');
  localStorage.removeItem('theme');
  localStorage.removeItem('palette');
  const server = fakeServer({ ...profile, language: 'en', theme: 'dark', palette: 'pink' });
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['es-CO']);
  open();
  expect(await screen.findByRole('heading', { level: 1, name: 'More' })).toBeVisible();
  // They arrive one right after the other, not together.
  await waitFor(() => { expect(screen.getByLabelText('Pink')).toBeChecked(); });
  expect(document.documentElement.dataset).toMatchObject({ theme: 'dark', palette: 'pink' });
  // Taking them is not choosing: the account must not get the defaults of a new device on the way.
  expect(server.profile).toMatchObject({ language: 'en', theme: 'dark', palette: 'pink' });
  vi.restoreAllMocks();
});

test('what nobody chose on this device never replaces what the account has', async () => {
  localStorage.removeItem('palette');
  const server = fakeServer(profile);
  open();
  await screen.findByLabelText('Oscura');
  // Meanwhile, on another device. This one hasn't heard yet.
  server.profile.palette = 'pink';
  await userEvent.click(screen.getByLabelText('Oscura'));
  await waitFor(() => { expect(server.profile.theme).toBe('dark'); });
  expect(server.profile.palette).toBe('pink');
  await waitFor(() => { expect(screen.getByLabelText('Rosa')).toBeChecked(); });
});

test('the account learns the time zone of the device', async () => {
  const server = fakeServer({ ...profile, timezone: 'Asia/Tokyo' });
  open();
  await waitFor(() => { expect(server.profile.timezone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone); });
});

test('the budget can be changed from the home page, and the new one is shown', async () => {
  const server = fakeServer(profile);
  const router = open('/');
  await follow('Cambiar presupuesto');
  const sheet = within(await screen.findByRole('dialog', { name: 'Cambiar presupuesto' }));
  const monthly = sheet.getByLabelText('Presupuesto del mes');
  await userEvent.clear(monthly);
  await userEvent.type(monthly, '1.050.000');
  expect(sheet.getByText('5 pruebas')).toBeVisible();
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar presupuesto' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(server.profile.monthly_test_budget).toBe(1_050_000);
  expect(screen.getByText(/^\$\s1\.050\.000$/)).toBeVisible();
  expect(router.state.location.search).toBe('');
});

test('the profile is not lost when there is no connection to save it', async () => {
  const server = fakeServer(profile);
  open();
  await follow('Cambiar perfil');
  const sheet = within(await screen.findByRole('dialog', { name: 'Cambiar perfil' }));
  await userEvent.type(sheet.getByLabelText('Nombre'), ' María ');
  await userEvent.click(within(sheet.getByRole('group', { name: 'Nunca quiero vender' })).getByLabelText('Hogar'));
  server.online = false;
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar perfil' }));
  expect(await sheet.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  expect(sheet.getByLabelText('Nombre')).toHaveValue('Ana María ');
  server.online = true;
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar perfil' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(server.profile).toMatchObject({ display_name: 'Ana María', niches_liked: [], niches_never: ['home'] });
});

test('saving with nothing changed closes it, and asks for nothing', async () => {
  const server = fakeServer(profile);
  open();
  await follow('Cambiar perfil');
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Cambiar perfil' })).getByRole('button', { name: 'Guardar perfil' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  // The time zone of the device is saved by itself.
  expect(server.calls.filter(({ method, body }) => method === 'PATCH' && !Object.hasOwn(body ?? {}, 'timezone'))).toEqual([]);
});

test('only what changed is saved: the rest may have changed on another device', async () => {
  const server = fakeServer(profile);
  open();
  await follow('Cambiar perfil');
  const sheet = within(await screen.findByRole('dialog', { name: 'Cambiar perfil' }));
  await userEvent.click(within(sheet.getByRole('group', { name: 'Nunca quiero vender' })).getByLabelText('Hogar'));
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar perfil' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(server.calls.filter(({ body }) => Object.hasOwn(body ?? {}, 'niches_never')).map(({ body }) => body)).toEqual([{ niches_never: ['home'], niches_liked: [] }]);
});

test('the sheet closes with its button, without saving', async () => {
  const server = fakeServer(profile);
  open();
  await follow('Cambiar perfil');
  await press('Cerrar');
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(server.calls.filter(({ body }) => Object.hasOwn(body ?? {}, 'display_name'))).toEqual([]);
});

test('signing out leads to the entrance, and the next person starts at the beginning', async () => {
  fakeServer(profile);
  const router = open();
  await press('Cerrar sesión');
  expect(await screen.findByRole('heading', { level: 1, name: 'Entra con tu correo' })).toBeVisible();
  await waitFor(() => { expect(router.state.location.pathname).toBe('/'); });
});

test('if the other devices could not be signed out, it says so', async () => {
  const server = fakeServer(profile);
  open();
  await screen.findByText('user-a@example.com');
  server.online = false;
  await press('Cerrar en todos mis dispositivos');
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
});
