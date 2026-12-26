import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, open, plain } from '../../test/screen.tsx';
import { fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const SECTIONS = ['Qué guardamos', 'Quién lo ve', 'Dónde está', 'Si conectas tu tienda', 'Por cuánto tiempo', 'Qué puedes hacer', 'Qué puede y qué no puede la app'];

test('it can be read before giving an email', async () => {
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  fakeServer(profile);
  open('/privacy');
  expect(await screen.findByRole('heading', { level: 1, name: 'Tus datos' })).toBeVisible();
  for (const name of SECTIONS) expect(screen.getByRole('heading', { name })).toBeVisible();
  expect(plain(document.body.textContent)).toContain('No puede prometer ganancias');
  expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/');
  // Nobody is in: there is nothing to download or delete.
  expect(screen.queryByRole('button')).toBeNull();
});

test('the way there is where the email is asked for', async () => {
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  fakeServer(profile);
  open('/');
  expect(await screen.findByRole('link', { name: 'Qué pasa con tus datos' })).toHaveAttribute('href', '/privacy');
});

test('inside, what can be done with them is one press away', async () => {
  fakeServer(profile);
  const router = open('/more');
  await userEvent.click(await screen.findByRole('link', { name: 'Tus datos' }));
  await screen.findByRole('heading', { level: 1, name: 'Tus datos' });
  expect(screen.getByRole('button', { name: 'Descargar mis datos' })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Eliminar mi cuenta' }));
  expect(within(await screen.findByRole('dialog')).getByRole('heading', { name: 'Eliminar mi cuenta' })).toBeVisible();
  await waitFor(() => { expect(router.state.location.pathname).toBe('/more'); });
});

test('whom to write to is only there when there is someone', async () => {
  fakeServer(profile);
  open('/privacy');
  await screen.findByRole('heading', { name: 'Qué guardamos' });
  expect(screen.queryByRole('heading', { name: 'A quién escribirle' })).toBeNull();
});

test('and then it is a link to write', async () => {
  vi.stubEnv('VITE_CONTACT_EMAIL', 'hola@example.com');
  fakeServer(profile);
  open('/privacy');
  expect(await screen.findByRole('link', { name: 'hola@example.com' })).toHaveAttribute('href', 'mailto:hola@example.com');
});
