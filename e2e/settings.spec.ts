import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

test('a panel keeps the keyboard inside, and gives the focus back when it closes', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Más' }).click();
  const opener = page.getByRole('link', { name: 'Cambiar perfil' });
  await opener.focus();
  await page.keyboard.press('Enter');
  const panel = page.getByRole('dialog', { name: 'Cambiar perfil' });
  await expect(panel).toBeVisible();
  await checkScreen(page, 'profile panel');
  // Backwards from the first control: the last one of the panel, or the browser's own bar, but never the page behind.
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement?.closest('dialog') !== null)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();

  await opener.click();
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL('/more');
});

test('the language and the dark theme stay after a reload', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByLabel('Oscura').check();
  await page.getByLabel('English').check();
  await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await checkScreen(page, 'more, in English');
  await page.reload();
  await expect(page.getByLabel('English')).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a person takes their data with them and deletes the account', async ({ page }) => {
  const { email } = await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Más' }).click();
  await page.getByRole('link', { name: 'Eliminar mi cuenta' }).click();
  const panel = page.getByRole('dialog', { name: 'Eliminar mi cuenta' });
  await checkScreen(page, 'delete panel');

  const [file] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Descargar mis datos antes' }).click()]);
  expect(JSON.parse(await readFile(await file.path(), 'utf8'))).toMatchObject({ email, data: { profiles: [{ display_name: 'Ana', monthly_test_budget: 690_000 }] } });

  await panel.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
  await expect(panel.getByRole('alert')).toContainText('Escribe la palabra ELIMINAR');
  await panel.getByLabel('Escribe ELIMINAR para confirmar').fill('eliminar');
  await panel.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
  await expect(page.getByText('Tu cuenta y tus datos se eliminaron.')).toBeInViewport({ ratio: 1 });
  await expect(page).toHaveURL('/');

  await page.getByLabel('Tu correo').fill(email);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Este correo no tiene invitación');
});
