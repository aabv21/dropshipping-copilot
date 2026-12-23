import { expect, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { AUTH_STORAGE_KEY } from '../src/lib/storedSession.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

test('with no connection it opens on the last data, says so, and refuses to pretend it saved', async ({ page, context }) => {
  await arriveSignedIn(page, 'Ana');
  await expect(page.getByText('3 pruebas')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Most hosts answer with this header, and it once left the app blank: the copy only matched its first request.
  expect((await page.request.get('/')).headers()['vary']).toContain('Origin');
  // The copy of the data is written a moment after it is read.
  await page.waitForTimeout(1_500);

  await context.setOffline(true);
  await page.goto('/');
  await expect(page.getByText('3 pruebas')).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Sin conexión');
  await checkScreen(page, 'home with no connection');

  // An address never visited before opens too.
  await page.goto('/more?open=budget');
  const panel = page.getByRole('dialog', { name: 'Cambiar presupuesto' });
  await panel.getByLabel('Presupuesto del mes').fill('900.000');
  await panel.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(panel.getByRole('alert')).toContainText('No se guardó porque no hay conexión');
  await expect(panel.getByLabel('Presupuesto del mes')).toHaveValue('900.000');

  await context.setOffline(false);
  await panel.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('row', { name: 'Presupuesto del mes' })).toContainText('900.000');
  await expect(page.getByRole('status')).toHaveCount(0);
});

test('with no connection and an hour gone, signing out is immediate, and the session does not come back with the connection', async ({ page, context }) => {
  await arriveSignedIn(page, 'Ana');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1_500);
  await context.setOffline(true);
  await page.evaluate((key) => {
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}') as object, expires_at: 1 }));
  }, AUTH_STORAGE_KEY);
  await page.goto('/more');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Entra con tu correo' })).toBeVisible({ timeout: 1_000 });
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY), { timeout: 1_000 }).toBeNull();

  // supabase-js was in the middle of renewing it, waiting longer each time: with the connection back, one of those goes through.
  await context.setOffline(false);
  await page.waitForTimeout(8_000);
  expect(await page.evaluate((key) => localStorage.getItem(key), AUTH_STORAGE_KEY)).toBeNull();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entra con tu correo' })).toBeVisible();
});
