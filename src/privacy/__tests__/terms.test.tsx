import { screen } from '@testing-library/react';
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

const outside = () => {
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  fakeServer(profile);
};

test('they can be read before accepting them, and say what the app doesn’t do', async () => {
  outside();
  open('/terms');
  expect(await screen.findByRole('heading', { level: 1, name: 'Condiciones de uso' })).toBeVisible();
  for (const name of ['Qué es la app', 'Las decisiones son tuyas', 'No prometemos ganancias', 'El asistente', 'Qué no está permitido', 'Cuánto cuesta', 'Lo que escribes es tuyo', 'Cómo termina']) expect(screen.getByRole('heading', { name })).toBeVisible();
  const text = plain(document.body.textContent) ?? '';
  expect(text).toContain('No vende, no compra, no publica anuncios ni cobra por ti.');
  expect(text).toContain('Hoy es gratis');
  expect(screen.getByRole('link', { name: 'Volver' })).toHaveAttribute('href', '/');
  expect(screen.getByRole('link', { name: 'Tus datos' })).toHaveAttribute('href', '/privacy');
});

test('the way there is where the email is asked for', async () => {
  outside();
  open('/');
  expect(await screen.findByText(/Al entrar aceptas las/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'condiciones de uso' })).toHaveAttribute('href', '/terms');
});

test('and on the page about the data, without signing in', async () => {
  outside();
  open('/privacy');
  expect(await screen.findByRole('link', { name: 'Condiciones de uso' })).toHaveAttribute('href', '/terms');
});

test('inside, they are in More, next to the data', async () => {
  fakeServer(profile);
  const router = open('/more');
  await userEvent.click(await screen.findByRole('link', { name: 'Condiciones de uso' }));
  await screen.findByRole('heading', { level: 1, name: 'Condiciones de uso' });
  await userEvent.click(screen.getByRole('link', { name: 'Tus datos' }));
  await screen.findByRole('heading', { level: 1, name: 'Tus datos' });
  await userEvent.click(screen.getByRole('link', { name: 'Condiciones de uso' }));
  expect(router.state.location.pathname).toBe('/terms');
});
