import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('it says what the person has, what Premium adds, and what does not exist yet', async () => {
  fakeServer(profile);
  open('/more');
  await userEvent.click(await screen.findByRole('link', { name: 'Tu plan' }));
  expect((await card('Hoy tienes')).text()).toContain('Gratis');
  const adds = await card('¿Qué agrega Premium?');
  expect(adds.getByRole('row', { name: /^Reportes/ })).toHaveTextContent('Archivo .csvTambién Excel, con formato');
  expect(adds.getByRole('row', { name: /^Ventas de Shopify/ })).toHaveTextContent('Ventas de ShopifyCon un archivoEntran solas');
  for (const soon of ['Lista semanal de productos', 'Reconocer fotos', 'Asistente']) expect(adds.getByRole('row', { name: (name) => name.startsWith(soon) })).toHaveTextContent('(pronto)');
  expect(adds.getByText('Próximamente')).toBeVisible();
  expect(adds.text()).toContain('Estamos construyendo Premium: todavía no se puede comprar y no se cobra nada.');
});

test('saying they are interested is written down, charges nothing, and can be taken back', async () => {
  const server = fakeServer(profile);
  open('/more/plan');
  await userEvent.click(await screen.findByRole('button', { name: 'Me interesa Premium' }));
  expect(await screen.findByText('Anotado: te escribiremos cuando esté.')).toHaveFocus();
  expect(server.profile.premium_interest_at).toMatch(/^2026-12-23T/);
  await userEvent.click(screen.getByRole('button', { name: 'Ya no me interesa' }));
  expect(await screen.findByRole('button', { name: 'Me interesa Premium' })).toBeVisible();
  expect(server.profile.premium_interest_at).toBeNull();
});

test('without a connection it does not pretend that it was written down', async () => {
  const server = fakeServer(profile);
  open('/more/plan');
  const button = await screen.findByRole('button', { name: 'Me interesa Premium' });
  server.online = false;
  await userEvent.click(button);
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(button).toBeVisible();
});

test('someone with Premium is not told that it is coming, nor asked whether they want it', async () => {
  fakeServer(profile).premium = true;
  open('/more/plan');
  await waitFor(async () => { expect((await card('Hoy tienes')).text()).toContain('Premium'); });
  expect(screen.queryByRole('button', { name: 'Me interesa Premium' })).toBeNull();
  expect(screen.queryByText('Próximamente')).toBeNull();
});

test('the assistant is no longer coming soon when it is on', async () => {
  fakeServer(profile).assistant.is_on = true;
  open('/more/plan');
  const adds = await card('¿Qué agrega Premium?');
  await waitFor(() => { expect(adds.getByRole('row', { name: /^Asistente/ })).not.toHaveTextContent('(pronto)'); });
  expect(adds.getByRole('row', { name: /^Asistente/ })).toHaveTextContent('100 mensajes al mes500 mensajes al mes');
  expect(adds.getByRole('row', { name: /^Anuncios escritos por el asistente/ })).toHaveTextContent('2 veces al mes20 veces al mes');
  expect(adds.getByRole('row', { name: /^Anuncios escritos por el asistente/ })).not.toHaveTextContent('(pronto)');
  expect(adds.getByRole('row', { name: /^Reconocer fotos/ })).toHaveTextContent('10 al mes100 al mes');
  expect(adds.getByRole('row', { name: /^Reconocer fotos/ })).not.toHaveTextContent('(pronto)');
  expect(adds.getByRole('row', { name: /^Lista semanal/ })).toHaveTextContent('(pronto)');
});
