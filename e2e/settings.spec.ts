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

test('the language, the dark theme and the color stay after a reload', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Más' }).click();
  const drawnIn = (name: string) => page.evaluate((variable) => {
    const sample = document.body.appendChild(document.createElement('i'));
    sample.style.color = `var(${variable})`;
    const { color } = getComputedStyle(sample);
    sample.remove();
    return color;
  }, name);
  // The palettes are tested with their numbers; here, that the choice reaches what is drawn, whatever the device prefers.
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await drawnIn('--accent')).toBe('rgb(12, 108, 236)');
  await page.getByLabel('Violeta').check();
  expect(await drawnIn('--accent')).toBe('rgb(125, 69, 232)');
  await page.getByLabel('Oscura').check();
  expect(await drawnIn('--accent')).toBe('rgb(175, 151, 255)');
  await page.getByLabel('English').check();
  await expect(page.getByRole('heading', { name: 'Your profile' })).toBeVisible();
  await checkScreen(page, 'more, in English');
  await page.reload();
  await expect(page.getByLabel('English')).toBeChecked();
  await expect(page.getByLabel('Violet')).toBeChecked();
  expect(await drawnIn('--accent')).toBe('rgb(175, 151, 255)');
  expect(await drawnIn('--bg')).toBe('rgb(18, 19, 22)');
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

test('the plan, the data and the terms have their own pages, and the last two open without signing in', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Qué pasa con tus datos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tus datos' })).toBeVisible();
  await checkScreen(page, 'privacy, without signing in');
  await page.getByRole('link', { name: 'Condiciones de uso' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Condiciones de uso' })).toBeVisible();
  await checkScreen(page, 'terms, without signing in');
  await page.getByRole('link', { name: 'Volver' }).click();
  await expect(page.getByRole('heading', { name: 'Entra con tu correo' })).toBeVisible();

  await arriveSignedIn(page, 'Ana');
  await page.goto('/more');
  await page.getByRole('link', { name: 'Tu plan' }).click();
  await expect(page.getByText('Próximamente')).toBeVisible();
  await page.getByRole('button', { name: 'Me interesa Premium' }).click();
  await expect(page.getByText('Anotado: te escribiremos cuando esté.')).toBeFocused();
  await checkScreen(page, 'plan');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ya no me interesa' })).toBeVisible();
  await page.getByRole('link', { name: 'Volver a Más' }).click();
  await page.getByRole('link', { name: 'Tus datos' }).click();
  await expect(page.getByRole('button', { name: 'Descargar mis datos' })).toBeVisible();
  await checkScreen(page, 'privacy');
});
