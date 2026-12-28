import { expect, test } from '@playwright/test';

import { codeFor, invite, newEmail, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

test('someone without an invitation reads why they cannot get in', async ({ page }) => {
  await page.goto('/');
  await checkScreen(page, 'sign in');
  await page.getByLabel('Tu correo').fill(newEmail());
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Este correo no tiene invitación');
  await checkScreen(page, 'no invitation');
});

test('a wrong code says so, and the right one gets in', async ({ page }) => {
  const email = await invite();
  await page.goto('/');
  await page.getByLabel('Tu correo').fill(email.toUpperCase());
  await page.keyboard.press('Enter');
  const code = await codeFor(email);
  const field = page.getByLabel('Código de 6 números');
  await field.fill(code === '000000' ? '111111' : '000000');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Ese código no es correcto');
  await checkScreen(page, 'code');
  // As when a phone drops the app while the person reads their email.
  await page.reload();
  await field.fill(`${code.slice(0, 3)} ${code.slice(3)}`);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: '¿Cuánto puedes gastar en probar productos?' })).toBeVisible();
});

test('on a shared device, the next person sees nothing of the previous one', async ({ page, context }) => {
  await arriveSignedIn(page, 'Marcela');
  await page.getByRole('link', { name: 'Más' }).click();
  await expect(page.getByText('Marcela')).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Entra con tu correo' })).toBeVisible();

  // Not even with no connection, when all there is to show is what stayed on the device.
  await goOffline(page);
  await page.goto('/more');
  await expect(page.getByRole('heading', { name: 'Entra con tu correo' })).toBeVisible();
  await context.setOffline(false);

  await arriveSignedIn(page, 'Julián');
  await page.getByRole('link', { name: 'Más' }).click();
  await expect(page.getByText('Julián')).toBeVisible();
  await expect(page.getByText('Marcela')).toHaveCount(0);
});
