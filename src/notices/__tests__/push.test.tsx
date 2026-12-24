import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { fakeDevice, takeDeviceAway } from '../../test/device.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  takeDeviceAway();
});

const ASKS = '¿Te avisamos en este dispositivo?';
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const isRead = () => screen.findByText(/^Aún no hay avisos/);

test('it says how it will be, asks once, and turns them on', async () => {
  const [device, server] = [fakeDevice(), fakeServer(profile)];
  open('/notices');
  const asks = await card(ASKS);
  expect(asks.text()).toContain('Máximo 2 al día, sin contar los de tu límite, y nunca de noche.');
  expect(asks.text()).toContain('Una prueba está cerca de su límite');
  expect(asks.text()).toContain('sin cifras ni nombres');
  expect(device.asked).toBe(0);
  await press('Activar');
  await waitFor(() => { expect(server.devices).toEqual(['https://web.push.apple.com/new-1']); });
  expect(device).toMatchObject({ asked: 1, key: 'public-key' });
  expect(server.calls.findLast(({ path }) => path.endsWith('save_push'))?.body).toEqual({ p_endpoint: 'https://web.push.apple.com/new-1', p_p256dh: 'Bkey', p_auth: 'secret' });
  expect(await screen.findByText('Listo: este dispositivo recibe tus avisos.')).toHaveFocus();
});

test('saying no is respected, and it can be turned on later from the choices', async () => {
  const server = [fakeDevice(), fakeServer(profile)][1] as ReturnType<typeof fakeServer>;
  open('/notices');
  await card(ASKS);
  await press('Ahora no');
  expect(screen.queryByRole('heading', { name: ASKS })).toBeNull();
  await userEvent.click(screen.getByRole('link', { name: 'Elegir qué me avisa' }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Activar' }));
  await waitFor(() => { expect(server.devices).toHaveLength(1); });
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dejar de avisarme aquí' }));
  await waitFor(() => { expect(server.devices).toEqual([]); });
});

test('a browser that refuses says how to change it', async () => {
  const device = fakeDevice({ answer: 'denied' });
  const server = fakeServer(profile);
  open('/notices');
  await card(ASKS);
  await press('Activar');
  expect(await screen.findByText(/Este navegador tiene bloqueados los avisos de la app/)).toBeVisible();
  expect([device.made, server.devices]).toEqual([0, []]);
});

test('when it can not be saved it does not say that it is on', async () => {
  const device = fakeDevice();
  const server = fakeServer(profile);
  open('/notices');
  await card(ASKS);
  server.online = false;
  await press('Activar');
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(device.endpoint).toBeNull();
  expect(screen.getByRole('button', { name: 'Activar' })).toBeVisible();
});

test('without the key of the owner, or in a browser that can not, nothing is offered', async () => {
  fakeDevice();
  vi.stubEnv('VITE_PUSH_PUBLIC_KEY', '');
  fakeServer(profile);
  open('/notices?open=choose');
  await isRead();
  expect(screen.queryByRole('heading', { name: ASKS })).toBeNull();
  const panel = within(await screen.findByRole('dialog'));
  expect(panel.queryByLabelText('Desde')).toBeNull();
  expect(panel.queryByRole('button', { name: 'Activar' })).toBeNull();
});

test('on an iPhone, in the browser, it says to install it first', async () => {
  fakeServer(profile);
  vi.stubEnv('VITE_PUSH_PUBLIC_KEY', 'public-key');
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: false });
  open('/notices');
  const asks = await card(ASKS);
  expect(asks.text()).toContain('Instala la app primero: toca Compartir y luego «Agregar a inicio».');
  expect(asks.queryByRole('button', { name: 'Activar' })).toBeNull();
});

test('the quiet hours and what a locked phone shows are of each person', async () => {
  fakeDevice();
  const server = fakeServer(profile);
  open('/notices?open=choose');
  const panel = within(await screen.findByRole('dialog', { name: 'Qué me avisa' }));
  expect(await panel.findByLabelText('Desde')).toHaveValue('21:00');
  await userEvent.clear(panel.getByLabelText('Hasta'));
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Escribe las dos horas.');
  await userEvent.type(panel.getByLabelText('Hasta'), '08:30');
  await userEvent.click(panel.getByLabelText('Mostrar nombres y cifras con el teléfono bloqueado'));
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => { expect(server.profile).toMatchObject({ quiet_from: '21:00:00', quiet_to: '08:30', notify_details: true }); });
});

test('the notices of whoever used this device before stop as soon as someone else comes in', async () => {
  const device = fakeDevice({ endpoint: 'https://web.push.apple.com/of-someone-else', permission: 'granted' });
  fakeServer(profile);
  open('/');
  await waitFor(() => { expect(device.endpoint).toBeNull(); });
});

test('leaving turns them off here, also with a server that does not answer', async () => {
  const device = fakeDevice({ endpoint: 'https://web.push.apple.com/mine', permission: 'granted' });
  device.shown = 2;
  const server = fakeServer(profile);
  server.devices = ['https://web.push.apple.com/mine'];
  open('/more');
  await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  await screen.findByRole('heading', { name: 'Entra con tu correo' });
  await waitFor(() => { expect(device.endpoint).toBeNull(); });
  await waitFor(() => { expect(server.devices).toEqual([]); });
  // They may say names and amounts.
  expect(device.shown).toBe(0);
});

test('leaving every device turns them off in all of them', async () => {
  fakeDevice();
  const server = fakeServer(profile);
  server.devices = ['https://web.push.apple.com/phone', 'https://web.push.apple.com/laptop'];
  open('/more');
  await userEvent.click(await screen.findByRole('button', { name: 'Cerrar en todos mis dispositivos' }));
  await screen.findByRole('heading', { name: 'Entra con tu correo' });
  expect(server.devices).toEqual([]);
});

test('one that was turned on stays on when the app opens again', async () => {
  const device = fakeDevice({ endpoint: 'https://web.push.apple.com/mine', permission: 'granted' });
  fakeServer(profile).devices = ['https://web.push.apple.com/mine'];
  open('/notices');
  await isRead();
  await act(() => new Promise((resolve) => { setTimeout(resolve, 50); }));
  expect(device.endpoint).toBe('https://web.push.apple.com/mine');
  expect(screen.queryByRole('heading', { name: ASKS })).toBeNull();
});
