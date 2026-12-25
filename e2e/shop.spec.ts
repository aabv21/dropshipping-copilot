import { expect, type Page, test } from '@playwright/test';

import { admin, local, removeInvited } from '../integration/stack.ts';
import { orderAfter } from '../scripts/shop-notice.ts';
import { signedNotice } from '../supabase/functions/_shared/shop/__tests__/sample.ts';
import { handleNotice } from '../supabase/functions/_shared/shop/attend.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const KEY = 'a-made-up-key-0001';
const SETTINGS = new Map([['SUPABASE_URL', local.url], ['SUPABASE_SERVICE_ROLE_KEY', local.service]]);

/** A person with Premium, who sells the lamp of the made-up orders. */
async function withPremium(page: Page) {
  const { id } = await arriveSignedIn(page, 'Ana');
  await admin.from('entitlements').upsert({ user_id: id, granted: true, granted_note: 'test' }).throwOnError();
  await admin.from('products').insert({ id: crypto.randomUUID(), user_id: id, name: 'Lámpara de luna' }).throwOnError();
  return id;
}
/** The shop writes to the address that is on the screen, and the code of the server attends it here. */
async function tell(address: string, topic: 'orders/create' | 'orders/updated', order: object, key = KEY) {
  const answer = await handleNotice(signedNotice(address.slice(0, address.lastIndexOf('/shopify/')), address.slice(-32), key, topic, order), (name) => SETTINGS.get(name) ?? '', fetch);
  return answer.status;
}

test('a shop is connected, and its first sale comes in by itself', async ({ page }) => {
  await withPremium(page);
  await page.goto('/more');
  await page.getByRole('link', { name: 'Traer mis ventas' }).click();
  await expect(page.getByRole('heading', { name: 'Que las ventas lleguen solas' })).toBeVisible();
  await checkScreen(page, 'the shop, with Premium');
  await page.getByRole('button', { name: 'Conectar mi tienda' }).click();
  await expect(page.getByRole('heading', { name: 'Dile a Shopify a dónde avisar' })).toBeVisible();
  const address = await page.getByText('/functions/v1/shopify/').innerText();
  await checkScreen(page, 'where Shopify writes');
  await page.getByRole('link', { name: 'Ya creé los dos' }).click();
  await expect(page.getByRole('textbox', { name: 'Clave' })).toBeVisible();
  await checkScreen(page, 'the key of the shop');
  await page.getByRole('textbox', { name: 'Clave' }).fill('a-made-up-key');
  await page.getByRole('button', { name: 'Guardar la clave' }).click();
  await expect(page.getByRole('heading', { name: 'Haz la prueba' })).toBeVisible();
  await checkScreen(page, 'waiting for the test');

  // The key was cut short, and the shop signs with all of it.
  const now = new Date();
  expect(await tell(address, 'orders/create', orderAfter('test', 1040, now))).toBe(401);
  await expect(page.getByRole('heading', { name: 'Llegó, pero con otra clave' })).toBeVisible();
  await checkScreen(page, 'it came with another key');
  await page.getByRole('textbox', { name: 'Clave' }).fill(KEY);
  await page.getByRole('button', { name: 'Guardar la clave' }).click();
  await expect(page.getByRole('heading', { name: 'Haz la prueba' })).toBeFocused();
  await page.getByRole('link', { name: 'No me llega' }).click();
  await expect(page.getByRole('dialog', { name: 'Si no te llega' })).toBeVisible();
  await checkScreen(page, 'if the test does not come');
  await page.getByRole('button', { name: 'Cerrar' }).click();

  expect(await tell(address, 'orders/create', orderAfter('test', 1040, now))).toBe(200);
  await expect(page.getByText('Falta uno. Suele tardar menos de un minuto.')).toBeVisible();
  // A real sale is as good as a test.
  expect(await tell(address, 'orders/updated', orderAfter('sent', 1041, now))).toBe(200);
  await expect(page.getByText('Conectada')).toBeVisible();
  await expect(page.getByRole('row', { name: 'Tienda a-shop.myshopify.com' })).toBeVisible();
  await checkScreen(page, 'the shop is connected');
  await page.goto('/ledger/orders');
  const road = page.locator('section', { has: page.getByRole('heading', { name: 'En camino' }) });
  await expect(road).toContainText('Lámpara de luna');
  await expect(road).toContainText('99.900');
  // The test isn't a sale.
  await expect(page.getByRole('main')).toContainText('De 1 pedido');

  await page.goto('/more/shop');
  await page.getByRole('link', { name: 'Desconectar' }).click();
  await expect(page.getByRole('dialog', { name: '¿Desconectar tu tienda?' })).toBeVisible();
  await checkScreen(page, 'closing the shop');
  await page.getByRole('dialog').getByRole('button', { name: 'Desconectar' }).click();
  await expect(page.getByRole('button', { name: 'Conectar mi tienda' })).toBeVisible();
  expect(await tell(address, 'orders/create', orderAfter('created', 1042, now))).toBe(404);
});

test('without Premium, the file is the way', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.goto('/more/shop');
  await expect(page.getByRole('heading', { name: 'Trae tus ventas con un archivo' })).toBeVisible();
  await checkScreen(page, 'the shop, without Premium');
  await page.getByRole('link', { name: 'Cómo bajarlo' }).click();
  await expect(page.getByRole('dialog', { name: 'Bajar tus pedidos de Shopify' })).toBeVisible();
});
