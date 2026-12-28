import { expect, type Page, test } from '@playwright/test';

import { admin, local, removeInvited } from '../integration/stack.ts';
import { orderAfter } from '../scripts/shop-notice.ts';
import { fulfillment, LAMP_LINE, lineOf, ROLLER_LINE, shopOrder, signedNotice } from '../supabase/functions/_shared/shop/__tests__/sample.ts';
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

test('what the shop cannot say is asked, and only then counts', async ({ page }) => {
  const id = await withPremium(page);
  const roller = crypto.randomUUID();
  // Shopify says the hour of the shop. In UTC, from seven in the evening it is already tomorrow.
  const inShop = (at: number) => `${new Date(at - 5 * 3_600_000).toISOString().slice(0, 19)}-05:00`;
  const now = inShop(Date.now());
  const day = inShop(Date.now() - 2 * 86_400_000).slice(0, 10);
  await admin.from('products').insert({ id: roller, user_id: id, name: 'Rodillo quitapelos' }).throwOnError();
  await admin.from('orders').insert({ id: crypto.randomUUID(), user_id: id, product_id: roller, units: 1, amount_minor: 39_900, state: 'placed', placed_on: day, note: 'Laura, de Cali' }).throwOnError();
  await page.goto('/more/shop');
  await page.getByRole('button', { name: 'Conectar mi tienda' }).click();
  const address = await page.getByText('/functions/v1/shopify/').innerText();
  await page.getByRole('link', { name: 'Ya creé los dos' }).click();
  await page.getByRole('textbox', { name: 'Clave' }).fill(KEY);
  await page.getByRole('button', { name: 'Guardar la clave' }).click();
  await expect(page.getByRole('heading', { name: 'Haz la prueba' })).toBeVisible();

  const other = lineOf(90, 'Lámpara Luna 3D con base', '99900.00');
  const order = (number: number, more: object) => shopOrder({ id: 5_500_000_000 + number, order_number: number, name: `#${String(number)}`, created_at: `${day}T12:00:00-05:00`, updated_at: `${day}T12:00:00-05:00`, ...more });
  const both = { line_items: [LAMP_LINE, ROLLER_LINE], total_price: '151800.00', current_total_price: '151800.00' };
  const sent = { updated_at: now, fulfillment_status: 'fulfilled', fulfillments: [fulfillment(now)] };
  // The 1042 never comes.
  expect(await Promise.all([
    tell(address, 'orders/create', order(1041, both)), tell(address, 'orders/updated', order(1041, { ...both, ...sent })), tell(address, 'orders/create', order(1043, {})),
    ...[1044, 1046].map((number) => tell(address, 'orders/create', order(number, { line_items: [other] }))),
    tell(address, 'orders/create', order(1045, { line_items: [ROLLER_LINE], total_price: '39900.00', current_total_price: '39900.00' })),
  ])).toEqual([200, 200, 200, 200, 200, 200]);

  await page.goto('/ledger/orders');
  await expect(page.getByRole('heading', { name: '3 ventas esperan una respuesta' })).toBeVisible();
  // The one written by hand, the 1043 and the two parts of the 1041.
  await expect(page.getByRole('main')).toContainText('De 4 pedidos');
  await checkScreen(page, 'sales that wait for an answer');
  await page.getByRole('link', { name: /^Responder/ }).click();
  await checkScreen(page, 'which product it is');
  await page.getByRole('combobox', { name: 'Para la app es' }).selectOption('Lámpara de luna');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Entraron 2 ventas.')).toBeFocused();

  await page.getByRole('link', { name: 'Comparar: Shopify #1045' }).click();
  await expect(page.getByRole('heading', { name: 'La que anotaste' })).toBeVisible();
  await checkScreen(page, 'the same sale twice');
  await page.getByRole('button', { name: 'Es la misma' }).click();
  await expect(page.getByText('Queda una sola, con el número de Shopify.')).toBeFocused();
  await expect(page.getByRole('main')).toContainText('De 6 pedidos');
  await expect(page.getByRole('listitem').filter({ hasText: 'Laura, de Cali' })).toContainText('Pedido #1045.');

  const road = page.locator('section', { has: page.getByRole('heading', { name: 'En camino' }) });
  await road.getByRole('link', { name: 'Lámpara de luna' }).click();
  await expect(page.getByRole('heading', { name: /^Es parte de un pedido de/ })).toContainText('151.800');
  await checkScreen(page, 'a part of an order');
  await page.getByRole('dialog').getByRole('button', { name: 'Llegó' }).click();
  await expect(page.getByText('En el mismo paquete: Rodillo quitapelos.')).toBeVisible();
  await expect(road).toHaveCount(0);

  await page.goto('/more/shop');
  await expect(page.getByRole('heading', { name: 'No falta ningún pedido' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pedidos de tu tienda, del #1041 al #1046' }).getByRole('listitem').nth(1)).toHaveText('#1042, puede estar por llegar');
  await checkScreen(page, 'how the shop is going');

  // Somebody changed the key in Shopify: nothing else would say why the sales stopped.
  expect(await tell(address, 'orders/create', order(1047, {}), 'another-made-up-key')).toBe(401);
  await page.goto('/ledger/orders');
  await expect(page.getByRole('heading', { name: 'Revisa la conexión con tu tienda' })).toBeVisible();
  await checkScreen(page, 'sales that do not come in');
});

test('without Premium, the file is the way', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.goto('/more/shop');
  await expect(page.getByRole('heading', { name: 'Trae tus ventas con un archivo' })).toBeVisible();
  await checkScreen(page, 'the shop, without Premium');
  await page.getByRole('link', { name: 'Cómo bajarlo' }).click();
  await expect(page.getByRole('dialog', { name: 'Bajar tus pedidos de Shopify' })).toBeVisible();
});
