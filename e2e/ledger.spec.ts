import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

test('a cost in dollars is recorded, corrected and cancelled, and the month always adds up', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Cuentas' }).click();
  await expect(page.getByText(/^No hay movimientos en/)).toBeVisible();
  await page.getByRole('link', { name: 'Registrar', exact: true }).click();

  const form = page.getByRole('dialog', { name: 'Registrar un movimiento' });
  await form.getByLabel('Publicidad').check();
  await form.getByLabel('Dólares').check();
  await form.getByLabel('Cuánto').fill('12');
  await expect(form.getByText(/^Son \$\s[\d.]+, a \$\s[\d.,]+ por dólar: la tasa oficial del/)).toBeVisible();
  await form.getByLabel('Para qué producto').selectOption('Agregar un producto…');
  await expect(form.getByLabel('Nombre del producto')).toBeFocused();
  await form.getByLabel('Nombre del producto').fill('Organizador de cables');
  await checkScreen(page, 'entry form, in dollars');
  await form.getByRole('button', { name: 'Me cobraron con otra tasa' }).click();
  await form.getByLabel('Pesos por cada dólar').fill('3.500');
  await form.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(form).toHaveCount(0);

  const out = page.getByRole('row', { name: /^Salió/ });
  await expect(out).toContainText('42.000');
  await expect(page.getByText('Organizador de cables')).toBeVisible();

  await page.getByRole('link', { name: 'Publicidad' }).click();
  await page.getByRole('button', { name: 'Corregir' }).click();
  const correction = page.getByRole('dialog', { name: 'Corregir' });
  await expect(correction.getByLabel('Cuánto')).toBeFocused();
  await correction.getByLabel('Cuánto').fill('10');
  await page.keyboard.press('Enter');
  await expect(correction).toHaveCount(0);
  await expect(out).toContainText('35.000');
  await expect(page.getByText(/^Escribiste US\$\s12,00 y lo cambiaste/)).toBeVisible();
  await checkScreen(page, 'ledger');

  await page.getByRole('link', { name: 'Publicidad' }).click();
  const entry = page.getByRole('dialog', { name: 'Publicidad' });
  await expect(entry.getByRole('list', { name: 'Historial' }).getByRole('listitem')).toHaveCount(2);
  await checkScreen(page, 'one entry');
  await entry.getByRole('button', { name: 'Anular' }).click();
  await entry.getByRole('button', { name: 'Sí, anular' }).click();
  await expect(page.getByText(/^Anulado el .* No cuenta\.$/)).toBeVisible();
  await expect(out).toHaveText(/^Salió\D*0$/);
});

test('a month with more than 1,000 entries adds up', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  const day = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await admin.from('ledger_entries').insert(Array.from({ length: 1_001 }, () => (
    { id: crypto.randomUUID(), user_id: id, type: 'tool', day, amount_minor: 1_000, currency: 'COP', main_minor: 1_000 }))).throwOnError();
  await page.goto('/ledger');
  await expect(page.getByRole('row', { name: /^Salió/ })).toContainText('1.001.000');
});

test('the month can be read with no connection, and what was typed waits for it', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.goto('/ledger?open=new');
  const form = page.getByRole('dialog');
  await form.getByLabel('Envío').check();
  await form.getByLabel('Cuánto').fill('14.500');
  await form.getByRole('button', { name: 'Guardar movimiento' }).click();
  const saved = page.getByRole('link', { name: 'Envío' });
  await expect(saved).toBeVisible();

  await goOffline(page);
  await page.reload();
  await expect(saved).toBeVisible();
  await page.getByRole('link', { name: 'Registrar', exact: true }).click();
  await form.getByLabel('Producto', { exact: true }).check();
  await form.getByLabel('Cuánto').fill('28.000');
  await form.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(form.getByRole('alert')).toContainText('No se guardó porque no hay conexión');
  await page.context().setOffline(false);
  await form.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByRole('row', { name: /^Salió/ })).toContainText('42.500');
});
