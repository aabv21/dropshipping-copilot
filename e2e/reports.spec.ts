import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { expect, type Page, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

async function download(page: Page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Descargar', exact: true }).click()]);
  return { name: file.suggestedFilename(), path: await file.path() };
}

test('the simple file is for everyone, and the full one needs Premium', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const product_id = crypto.randomUUID();
  const day = '2026-11-10';
  await admin.from('products').insert({ id: product_id, user_id, name: 'Cepillo de vapor' }).throwOnError();
  const order_id = crypto.randomUUID();
  await admin.from('orders').insert({ id: order_id, user_id, product_id, units: 1, amount_minor: 89_900, state: 'delivered', placed_on: day, delivered_on: day }).throwOnError();
  const entry = { user_id, product_id, day, currency: 'COP' };
  await admin.from('ledger_entries').insert([
    { ...entry, id: crypto.randomUUID(), type: 'sale', amount_minor: 89_900, main_minor: 89_900, order_id },
    { ...entry, id: crypto.randomUUID(), type: 'ad_spend', day: '2026-11-12', amount_minor: 30_000, main_minor: 30_000, note: '=HYPERLINK("http://example.com")' },
  ]).throwOnError();

  await page.goto('/ledger/numbers?month=2026-11');
  await page.getByRole('link', { name: 'Descargar reporte' }).click();
  await expect(page.getByText('2 movimientos y 1 pedido.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Reporte completo/ })).toBeDisabled();
  await checkScreen(page, 'download a report');
  const simple = await download(page);
  expect(simple.name).toBe('dropshipping-copilot-2026-11-01-2026-11-30.csv');
  expect(readFileSync(simple.path, 'utf8').split('\r\n').slice(1)).toEqual([
    '2026-11-10;"Venta entregada";"Cepillo de vapor";89900;;;', `2026-11-12;"Publicidad";"Cepillo de vapor";-30000;;;"'=HYPERLINK(""http://example.com"")"`, '',
  ]);

  await admin.from('entitlements').insert({ user_id, granted: true }).throwOnError();
  await page.reload();
  await page.getByText('Reporte completo, en Excel').click();
  const full = await download(page);
  expect(full.name).toBe('dropshipping-copilot-2026-11-01-2026-11-30.xlsx');
  execFileSync('unzip', ['-tq', full.path]);
  expect(execFileSync('unzip', ['-p', full.path, 'xl/worksheets/sheet1.xml'], { encoding: 'utf8' })).toContain('<v>59900</v>');
});
