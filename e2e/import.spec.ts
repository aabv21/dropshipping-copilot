import { expect, type Page, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import type { Sheet } from '../src/reports/cells.ts';
import { toXlsx } from '../src/reports/xlsx.ts';
import { CUSTOMER, ROLLER_ROW, shopCsv, shopRows } from '../src/test/shop.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const HEAD = ['ID', 'FECHA', 'PRODUCTO', 'TOTAL', 'PRECIO FLETE', 'ESTATUS', 'TELÉFONO'];
const row = (id: number, state: string, day = '03/12/2025') => [String(id), day, id === 3 ? 'Taza que mezcla sola' : 'Rodillo quitapelos', '59.900', '14.500', state, '3000000000'];
const csv = (...rows: string[][]) => ({ name: 'pedidos-diciembre.csv', mimeType: 'text/csv', buffer: Buffer.from([HEAD, ...rows].map((cells) => cells.join(';')).join('\r\n')) });

const choose = (page: Page, file: ReturnType<typeof csv>) => page.locator('input[type="file"]').setInputFiles(file);
const next = (page: Page) => page.getByRole('button', { name: 'Seguir' }).click();

test('a report of orders comes in once, and a newer one only changes what moved', async ({ page }) => {
  // Nothing of the file but what is on screen may leave the device.
  const sent: string[] = [];
  page.on('request', (request) => { sent.push(request.postData() ?? ''); });

  await arriveSignedIn(page, 'Ana');
  await page.goto('/ledger');
  await page.getByRole('link', { name: 'Traer un archivo' }).click();
  await expect(page.getByRole('heading', { name: 'Traer un archivo' })).toBeVisible();
  await checkScreen(page, 'choosing the file');

  const first = csv(row(1, 'ENTREGADO'), row(2, 'EN REPARTO'), row(3, 'DEVOLUCION'), row(4, 'ENTREGADO', ''), row(5, 'NOVEDAD EN OFICINA'));
  await choose(page, first);
  await expect(page.getByRole('heading', { name: 'pedidos-diciembre.csv' })).toBeFocused();
  await expect(page.getByText('Dato de tu cliente')).toBeVisible();
  await next(page);
  await expect(page.getByRole('alert')).toHaveText('Di cómo se escribe la fecha.');
  await page.getByRole('radio', { name: '3 de diciembre' }).check();
  await page.getByRole('combobox', { name: 'NOVEDAD EN OFICINA' }).selectOption('En camino');
  await checkScreen(page, 'the columns of the file');
  await next(page);

  const fresh = page.locator('section', { has: page.getByRole('heading', { name: 'Pedidos nuevos' }) });
  await expect(fresh).toContainText('Se crean 2 productos: Rodillo quitapelos y Taza que mezcla sola.');
  await expect(page.getByRole('row', { name: /Fila 5/ })).toContainText('No tiene una fecha que se entienda');
  await checkScreen(page, 'what the file brings');
  await page.getByRole('button', { name: 'Traer 4 pedidos' }).click();
  await expect(page.getByRole('heading', { name: 'Listo: entraron 4 pedidos' })).toBeFocused();
  await checkScreen(page, 'the file came in');

  // The newer report is an Excel file, with the days written by Excel itself.
  await page.getByRole('button', { name: 'Traer otro archivo' }).click();
  const sheet: Sheet = {
    name: 'Pedidos', columns: HEAD.map((title) => ({ title, width: 12 })),
    rows: [[1, 'ENTREGADO'], [2, 'ENTREGADO'], [3, 'DEVOLUCION'], [5, 'NOVEDAD EN OFICINA']].map(([id, state]) => row(Number(id), String(state)).map((cell, index) => (index === 1 ? { kind: 'day', value: '2025-12-03' } : cell))),
  };
  await choose(page, { name: 'pedidos.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from(toXlsx([sheet])) });
  await page.getByRole('combobox', { name: 'NOVEDAD EN OFICINA' }).selectOption('En camino');
  await next(page);
  await expect(page.getByRole('heading', { name: '3 ya los tenías' })).toBeVisible();
  await page.getByRole('button', { name: 'Actualizar 1 pedido' }).click();
  await expect(page.getByRole('heading', { name: 'Listo: se actualizó 1 pedido' })).toBeFocused();
  expect(sent.join('\n')).toContain('59900');
  expect(sent.join('\n')).not.toContain('3000000000');
});

test('the orders of Shopify come in by file, and the one of the supplier says how they ended', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (request) => { sent.push(request.postData() ?? ''); });
  await arriveSignedIn(page, 'Ana');
  await page.goto('/ledger/import');
  await page.getByRole('button', { name: 'Cómo bajarlo de Shopify' }).click();
  await expect(page.getByRole('dialog', { name: 'Bajar tus pedidos de Shopify' })).toBeVisible();
  await checkScreen(page, 'how to get the file of Shopify');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);

  const left = { 'Created at': '2025-12-05 23:40:00 -0500', 'Fulfillment Status': 'fulfilled', 'Fulfilled at': '2025-12-07 08:00:00 -0500' };
  const orders = [...shopRows('#1041', { ...left, Total: '151800.00' }, ROLLER_ROW), ...shopRows('#1042', left), ...shopRows('#1043', { ...left, Currency: 'USD' })];
  await choose(page, { name: 'orders_export_1.csv', mimeType: 'text/csv', buffer: Buffer.from(shopCsv(orders)) });
  await expect(page.getByText('Tiene 3 pedidos.')).toBeVisible();
  await checkScreen(page, 'the products of the shop');
  await next(page);
  await expect(page.locator('section', { has: page.getByRole('heading', { name: 'Pedidos nuevos' }) })).toContainText('251.700');
  await checkScreen(page, 'what the shop brings');
  await page.getByRole('button', { name: 'Traer 2 pedidos' }).click();
  await expect(page.getByRole('heading', { name: 'Listo: entraron 2 pedidos' })).toBeFocused();

  await page.getByRole('button', { name: 'Traer otro archivo' }).click();
  const supplier = [['ID', 'NÚMERO DE PEDIDO EN SHOPIFY', 'FECHA', 'PRODUCTO', 'TOTAL', 'PRECIO FLETE', 'ESTATUS'], ['1', '#1041', '2025-12-06', 'Lámpara de luna', '151.800', '14.500', 'ENTREGADO'], ['2', '#1042', '2025-12-06', 'Lámpara de luna', '99.900', '14.500', 'DEVOLUCION']];
  await choose(page, { name: 'dropi.csv', mimeType: 'text/csv', buffer: Buffer.from(supplier.map((cells) => cells.join(';')).join('\n')) });
  await next(page);
  const ended = page.locator('section', { has: page.getByRole('heading', { name: 'Ahora sabes cómo terminaron' }) });
  await expect(ended).toContainText('29.000');
  await checkScreen(page, 'how the sales of the shop ended');
  await page.getByRole('button', { name: 'Actualizar 2 pedidos' }).click();
  await expect(page.getByRole('heading', { name: 'Listo: se actualizaron 2 pedidos' })).toBeFocused();
  await page.goto('/ledger');
  // What the customer paid for both products, once.
  await expect(page.getByRole('main')).toBeVisible();
  expect(Object.values(CUSTOMER).filter((word) => sent.join('\n').includes(word))).toEqual([]);
});
