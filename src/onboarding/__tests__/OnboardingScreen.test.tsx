import 'fake-indexeddb/auto';

import { focusManager, onlineManager } from '@tanstack/react-query';
import { persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { App } from '../../app/App.tsx';
import { routes } from '../../app/routes.tsx';
import { clearCache, createUserCache } from '../../lib/offlineCache.ts';
import type { Profile } from '../../profile/useProfile.ts';
import { profile } from '../../test/profile.ts';
import { fakeServer } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';

const newcomer: Profile = {
  ...profile, display_name: null, timezone: null, sells_on: [], niches_liked: [], niches_never: [], experience: null,
  monthly_test_budget: null, max_loss_per_test: null, onboarding_completed_at: null,
};
const RATE = [{ day: '2026-12-23', rate: 3_450 }];

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T15:00:00Z') });
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
});
afterEach(() => {
  onlineManager.setOnline(true);
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = () => render(<App router={createMemoryRouter(routes)} />);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const monthly = () => screen.getByLabelText('Presupuesto del mes');
const loss = () => screen.getByLabelText('Lo máximo que puedes perder en cada prueba');
async function retype(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, text);
}
async function toBudget() {
  open();
  await title('¿Cuánto puedes gastar en probar productos?');
  await screen.findByLabelText('Presupuesto del mes');
}
const saves = (server: ReturnType<typeof fakeServer>, field: string) => server.calls.filter(({ method, body }) => method === 'PATCH' && Object.hasOwn(body as object, field));

test('someone new goes through the four steps once, and then to their business', async () => {
  const server = fakeServer(newcomer, RATE);
  await toBudget();
  expect(screen.getByText('Paso 1 de 4')).toBeVisible();
  // There is nothing before it, and nobody is asked where they sell.
  expect(screen.queryByRole('button', { name: 'Volver' })).not.toBeInTheDocument();
  expect(screen.queryByRole('radio')).not.toBeInTheDocument();
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  await press('Seguir');
  await title('¿Por dónde vendes, o piensas vender?');
  await userEvent.click(screen.getByLabelText('WhatsApp'));
  await press('Seguir');
  await title('¿Qué te gustaría vender, y qué nunca?');
  await userEvent.click(within(screen.getByRole('group', { name: 'Me gusta vender' })).getByLabelText('Hogar'));
  await press('Seguir');
  await title('¿Cuánto has vendido por internet?');
  await userEvent.click(screen.getByLabelText(/Estoy empezando/));
  await press('Terminar');
  await title('Tu negocio');
  expect(server.profile).toMatchObject({ monthly_test_budget: 690_000, max_loss_per_test: 210_000, sells_on: ['whatsapp'], niches_liked: ['home'], experience: 'starting' });

  cleanup();
  open();
  await title('Tu negocio');
});

test('the budget cannot be skipped; the rest can', async () => {
  const server = fakeServer(newcomer, RATE);
  await toBudget();
  expect(screen.queryByRole('button', { name: 'Saltar' })).not.toBeInTheDocument();
  await press('Seguir');
  await title('¿Por dónde vendes, o piensas vender?');
  await press('Saltar');
  await title('¿Qué te gustaría vender, y qué nunca?');
  await press('Saltar');
  await title('¿Cuánto has vendido por internet?');
  await press('Saltar');
  await title('Tu negocio');
  expect(server.profile).toMatchObject({ sells_on: [], experience: null });
});

test('closing it halfway comes back to the same step, with what was saved', async () => {
  fakeServer(newcomer, RATE);
  await toBudget();
  cleanup();
  open();
  await title('¿Cuánto puedes gastar en probar productos?');
  await screen.findByLabelText('Presupuesto del mes');
  await retype(monthly(), '800.000');
  await press('Seguir');
  await title('¿Por dónde vendes, o piensas vender?');
  await press('Saltar');
  await title('¿Qué te gustaría vender, y qué nunca?');
  cleanup();
  open();
  await title('¿Qué te gustaría vender, y qué nunca?');
  await press('Volver');
  await press('Volver');
  expect(monthly()).toHaveValue('$\u00a0800.000');
});

test('each step takes the focus to its title, for whoever cannot see it change', async () => {
  fakeServer(newcomer, RATE);
  await toBudget();
  await press('Seguir');
  expect(await title('¿Por dónde vendes, o piensas vender?')).toHaveFocus();
});

test('it suggests a budget at the rate of the day and says how many tests it gives', async () => {
  fakeServer(newcomer, RATE);
  await toBudget();
  expect(monthly()).toHaveValue('$\u00a0690.000');
  expect(monthly()).toHaveAccessibleDescription('Sugerencia, 200 dólares a la tasa oficial del 23 de diciembre');
  expect(loss()).toHaveValue('$\u00a0210.000');
  expect(screen.getByText('3 pruebas')).toBeVisible();
  expect(screen.getByText(/Sobran \$\s60\.000/)).toBeVisible();

  await retype(monthly(), '420.000');
  expect(screen.getByText('2 pruebas')).toBeVisible();
  expect(monthly()).not.toHaveAccessibleDescription(/Sugerencia/);
});

test.each([['no rate', []], ['a rate from 6 days ago', [{ day: '2026-12-17', rate: 3_450 }]]])('with %s it suggests nothing and explains how to choose', async (_case, rates) => {
  fakeServer(newcomer, rates);
  await toBudget();
  expect(monthly()).toHaveValue('');
  expect(loss()).toHaveValue('');
  expect(screen.getByText(/Elige un monto que puedas perder completo/)).toBeVisible();
  expect(screen.queryByText(/Sugerencia/)).not.toBeInTheDocument();
});

test('losing more than the budget is refused next to the field, without asking the server', async () => {
  const server = fakeServer(newcomer, RATE);
  await toBudget();
  await retype(loss(), '900.000');
  await press('Seguir');
  expect(loss()).toHaveAccessibleDescription(/Una prueba no puede perder más que tu presupuesto del mes. Escribe \$\s690\.000 o menos/);
  expect(loss()).toHaveFocus();
  expect(saves(server, 'monthly_test_budget')).toEqual([]);
});

test.each(['', '0', '12,5', 'mucho'])('"%s" is not an amount, and the field says how to write it', async (typed) => {
  const server = fakeServer(newcomer);
  await toBudget();
  if (typed !== '') await userEvent.type(monthly(), typed);
  await userEvent.type(loss(), '1');
  await press('Seguir');
  expect(monthly()).toHaveAccessibleDescription(/Escribe el monto en pesos, sin centavos/);
  expect(monthly()).toHaveFocus();
  expect(saves(server, 'monthly_test_budget')).toEqual([]);
});

test('a niche is liked or refused, never both', async () => {
  const server = fakeServer({ ...newcomer, monthly_test_budget: 690_000, max_loss_per_test: 210_000 });
  localStorage.setItem('first-step', '3');
  open();
  const liked = within(await screen.findByRole('group', { name: 'Me gusta vender' }));
  const never = within(screen.getByRole('group', { name: 'Nunca quiero vender' }));
  await userEvent.click(liked.getByLabelText('Salud'));
  await userEvent.click(liked.getByLabelText('Hogar'));
  await userEvent.click(never.getByLabelText('Salud'));
  expect(liked.getByLabelText('Salud')).not.toBeChecked();
  await press('Seguir');
  await title('¿Cuánto has vendido por internet?');
  expect(server.profile).toMatchObject({ niches_liked: ['home'], niches_never: ['health'] });
});

test('with no connection it says it was not saved, keeps what was typed and lets them try again', async () => {
  const server = fakeServer(newcomer, RATE);
  await toBudget();
  await retype(monthly(), '800.000');
  server.online = false;
  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  expect(monthly()).toHaveValue('800.000');
  server.online = true;
  await press('Seguir');
  await title('¿Por dónde vendes, o piensas vender?');
  expect(server.profile.monthly_test_budget).toBe(800_000);
});

async function leaveOldCopy(old: Profile) {
  const saved = createUserCache('user-a');
  saved.client.setQueryData(['profile'], old);
  await persistQueryClientSave({ queryClient: saved.client, ...saved.persistOptions });
}
const comeBackToTheApp = () => {
  act(() => { focusManager.setFocused(false); });
  act(() => { focusManager.setFocused(true); });
};
const rateRequests = (server: ReturnType<typeof fakeServer>) => server.calls.filter(({ path }) => path.endsWith('exchange_rates')).length;

test('a rate that arrives late never replaces what was typed', async () => {
  const server = fakeServer(newcomer, RATE);
  server.ratesFail = true;
  await toBudget();
  await screen.findByText(/Elige un monto que puedas perder completo/);
  await retype(monthly(), '500000');
  const field = monthly();
  Object.assign(server, { ratesFail: false, delay: 20 });
  comeBackToTheApp();
  // The other field was never touched, so it does take the suggestion.
  await waitFor(() => { expect(loss()).toHaveValue('$\u00a0210.000'); });
  expect(monthly()).toHaveValue('500000');
  expect(monthly()).toBe(field);
});

test('a rate that arrives while the box is open waits until it is left', async () => {
  const server = fakeServer(newcomer, RATE);
  server.ratesFail = true;
  await toBudget();
  await screen.findByText(/Elige un monto que puedas perder completo/);
  await userEvent.click(monthly());
  Object.assign(server, { ratesFail: false, delay: 20 });
  comeBackToTheApp();
  await waitFor(() => { expect(loss()).toHaveValue('$\u00a0210.000'); });
  expect(monthly()).toHaveValue('');
  await userEvent.type(monthly(), '150000');
  expect(monthly()).toHaveValue('150000');
  await userEvent.clear(monthly());
  await userEvent.click(loss());
  // What the person emptied stays empty.
  expect(monthly()).toHaveValue('');
});

test('a box that was opened and left as it was takes the suggestion', async () => {
  const server = fakeServer(newcomer, RATE);
  server.ratesFail = true;
  await toBudget();
  await screen.findByText(/Elige un monto que puedas perder completo/);
  await userEvent.click(monthly());
  Object.assign(server, { ratesFail: false, delay: 20 });
  comeBackToTheApp();
  await waitFor(() => { expect(loss()).toHaveValue('$\u00a0210.000'); });
  await userEvent.click(loss());
  expect(monthly()).toHaveValue('$\u00a0690.000');
});

test('a connection that comes back never replaces what was typed', async () => {
  await leaveOldCopy(newcomer);
  const server = fakeServer(newcomer, RATE);
  server.delay = 20;
  onlineManager.setOnline(false);
  await toBudget();
  await retype(monthly(), '500000');
  act(() => { onlineManager.setOnline(true); });
  await waitFor(() => { expect(rateRequests(server)).toBeGreaterThan(0); });
  await waitFor(() => { expect(loss()).toHaveValue('$\u00a0210.000'); });
  expect(monthly()).toHaveValue('500000');
});

const withBudget: Profile = { ...newcomer, monthly_test_budget: 690_000, max_loss_per_test: 210_000 };

test('what was answered on another device is not erased by the old copy on this one', async () => {
  await leaveOldCopy(withBudget);
  localStorage.setItem('first-step', '2');
  const server = fakeServer({ ...withBudget, sells_on: ['whatsapp', 'social'] });
  server.delay = 20;
  open();
  await title('¿Por dónde vendes, o piensas vender?');
  expect(screen.getByLabelText('WhatsApp')).toBeChecked();
  await press('Seguir');
  await title('¿Qué te gustaría vender, y qué nunca?');
  expect(server.profile.sells_on).toEqual(['whatsapp', 'social']);
});

test('opened with no connection, what was chosen stays when it comes back, and the rest is brought up to date', async () => {
  await leaveOldCopy(withBudget);
  localStorage.setItem('first-step', '3');
  const server = fakeServer({ ...withBudget, sells_on: ['whatsapp', 'social'] });
  server.delay = 20;
  // The device itself, not only the reads: a setting saved meanwhile would bring the rest with its answer.
  const device = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  open();
  await userEvent.click(within(await screen.findByRole('group', { name: 'Me gusta vender' })).getByLabelText('Hogar'));
  device.mockRestore();
  act(() => { onlineManager.setOnline(true); });
  await waitFor(() => { expect(server.calls.some(({ method, path }) => method === 'GET' && path.endsWith('profiles'))).toBe(true); });
  await press('Volver');
  await waitFor(() => { expect(screen.getByLabelText('WhatsApp')).toBeChecked(); });
  await press('Seguir');
  await title('¿Qué te gustaría vender, y qué nunca?');
  expect(within(screen.getByRole('group', { name: 'Me gusta vender' })).getByLabelText('Hogar')).toBeChecked();
});

test('whoever signed in with the wrong email can leave', async () => {
  fakeServer(newcomer, RATE);
  await toBudget();
  expect(screen.getByText('user-a@example.com')).toBeVisible();
  await press('Cerrar sesión');
  await title('Entra con tu correo');
  expect(localStorage.getItem('first-step')).toBeNull();
});
