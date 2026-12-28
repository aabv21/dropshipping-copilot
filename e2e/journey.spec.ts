import { readFile } from 'node:fs/promises';

import { expect, type Page, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { arriveSignedIn } from './helpers.ts';

test.afterAll(removeInvited);

/** Records an expense the way a person does, from wherever the button is. */
async function spend(page: Page, kind: string, amount: string, product: string) {
  await page.getByRole('link', { name: 'Registrar', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Registrar un movimiento' });
  await form.getByLabel(kind, { exact: true }).check();
  await form.getByLabel('Cuánto').fill(amount);
  await form.getByLabel('Para qué producto').selectOption(product);
  await form.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(form).toHaveCount(0);
}

test('from the first expense to the report, everything typed adds up the same everywhere', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Registrar un movimiento' }).click();
  const sale = page.getByRole('dialog', { name: 'Registrar un movimiento' });
  await sale.getByLabel('Venta').check();
  await sale.getByLabel('Cuánto paga el cliente').fill('89.900');
  await sale.getByLabel('Qué vendiste').selectOption('Agregar un producto…');
  await sale.getByLabel('Nombre del producto').fill('Cepillo de vapor');
  await sale.getByRole('button', { name: 'Guardar venta' }).click();
  await expect(page).toHaveURL('/ledger/orders');
  await page.getByRole('link', { name: 'Movimientos' }).click();
  await spend(page, 'Producto', '28.000', 'Cepillo de vapor');
  await spend(page, 'Publicidad', '12.500', 'Todo el negocio');

  // Before it arrives, a sale is not a profit.
  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { name: 'Has puesto' })).toBeVisible();
  await expect(page.getByText(/40\.500/).first()).toBeVisible();

  await page.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('link', { name: 'Pedidos', exact: true }).click();
  await page.getByRole('button', { name: 'Ya lo envié' }).click();
  await page.getByRole('button', { name: 'Llegó' }).click();
  await expect(page.getByText('Cepillo de vapor: llegó hoy.')).toBeVisible();

  await page.getByRole('link', { name: 'Números' }).click();
  await page.getByRole('link', { name: 'Registrar tiempo' }).click();
  await page.getByLabel('Horas').fill('2');
  await page.getByRole('button', { name: 'Guardar tiempo' }).click();
  const won = page.locator('section', { has: page.getByRole('heading', { name: '¿Gané?' }) });
  await expect(won).toContainText('49.400');
  await expect(won).toContainText('24.700');

  await page.getByRole('link', { name: 'Descargar reporte' }).click();
  await expect(page.getByText('3 movimientos y 1 pedido.')).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar', exact: true }).click()]);
  const rows = (await readFile(await file.path(), 'utf8')).split('\r\n').slice(1, -1);
  expect(rows.reduce((sum, row) => sum + Number(row.split(';')[3]), 0)).toBe(49_400);
  await page.getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { name: /te quedaron$/ })).toBeVisible();
  await expect(page.locator('.hero').first()).toContainText('49.400');
});
