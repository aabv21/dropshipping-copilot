import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const dayAgo = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));

/** A kitchen product with everything looked up, worth testing if it weren't for its price. */
async function pan(user_id: string, name: string, price: number) {
  const product_id = crypto.randomUUID();
  await admin.from('products').insert({ id: product_id, user_id, name }).throwOnError();
  await admin.from('product_checks').insert({
    user_id, product_id, niche: 'kitchen', origin: 'US', q_video: 'yes', q_home: 'yes', q_price: 'no', q_big: 'no', q_parts: 'yes', q_permit: 'no', q_brand: 'no',
    price, cost: 15_000, fees: 4_000, shipping: 14_600, back: 9_000, arrives: 88,
  }).throwOnError();
  const look = (row: object) => ({ user_id, product_id, day: dayAgo(0), trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row });
  await admin.from('observations').insert([
    look({ source: 'trends_origin', country: 'US', trend: 'up' }), look({ source: 'trends_here', country: 'CO', trend: 'same' }), look({ source: 'amazon', country: 'US', rank: 'listed' }),
    look({ source: 'tiktok', country: 'US', found: true }), look({ source: 'offers_here', country: 'CO', offers: 19, low: 74_900, high: 129_900 }), look({ source: 'ads_here', country: 'CO', ads: 4 }),
  ] as never).throwOnError();
  return product_id;
}

test('what keeps happening becomes a rule once the person agrees, and a later win takes it back', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const lost: string[] = [];
  for (const [name, price, ads] of [['Rallador eléctrico', 92_900, 74_000], ['Picador de verduras', 94_900, 61_000], ['Olla arrocera pequeña', 119_900, 112_000]] as const) {
    const product_id = await pan(user_id, name, price);
    lost.push(product_id);
    await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id, loss_limit: 100_000, daily: 20_000, started_on: dayAgo(12), stopped_on: dayAgo(8), verdict: 'test', snapshot: { costs: { price } }, reason: lost.length < 3 ? 'price' : null }).throwOnError();
    await admin.from('ledger_entries').insert({ id: crypto.randomUUID(), user_id, product_id, type: 'ad_spend', day: dayAgo(11), amount_minor: ads, currency: 'COP', main_minor: ads }).throwOnError();
  }
  const mixer = await pan(user_id, 'Batidora de mano', 99_900);
  await page.goto(`/radar/${mixer}`);
  await expect(page.getByText('73 de 100', { exact: true })).toBeVisible();

  await page.goto(`/radar/${lost[2] ?? ''}`);
  await page.getByRole('radio', { name: 'El precio' }).check();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Ya van 3 veces' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Rallador eléctrico/ })).toContainText('74.000');
  await checkScreen(page, 'something that repeats');
  await page.getByRole('button', { name: 'Que lo aprenda' }).click();
  await expect(page.getByText(/^Aprendido/)).toBeFocused();

  await page.goto(`/radar/${mixer}`);
  const used = page.locator('section', { has: page.getByRole('heading', { name: 'Contó algo que aprendió de ti' }) });
  await expect(used).toContainText('Sin eso tendría 73 de 100, y diría «Pruébalo».');
  await checkScreen(page, 'a product with something learned');
  await used.getByRole('link', { name: 'Ver lo que ha aprendido' }).click();
  await expect(page.getByRole('heading', { name: 'Lo tiene siempre en cuenta' })).toBeVisible();
  await checkScreen(page, 'what the app has learned');

  const winner = await pan(user_id, 'Lámpara de cocina', 109_900);
  await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id: winner, loss_limit: 210_000, daily: 35_000, started_on: dayAgo(16), stopped_on: dayAgo(10), ads_complete_to: dayAgo(10), verdict: 'test', snapshot: { costs: { price: 109_900 } } }).throwOnError();
  const orders = Array.from({ length: 12 }, () => ({ id: crypto.randomUUID(), user_id, product_id: winner, units: 1, amount_minor: 109_900, state: 'delivered', placed_on: dayAgo(15), shipped_on: dayAgo(14), delivered_on: dayAgo(9) }));
  await admin.from('orders').insert(orders).throwOnError();
  await admin.from('ledger_entries').insert(orders.map(({ id: order_id }) => ({ id: crypto.randomUUID(), user_id, product_id: winner, order_id, type: 'sale', day: dayAgo(9), amount_minor: 109_900, currency: 'COP', main_minor: 109_900 }))).throwOnError();
  await page.reload();
  await expect(page.getByText('Era una regla. Ganaste con Lámpara de cocina, así que volvió a ser un recordatorio.')).toBeVisible();
  await page.getByRole('button', { name: /^Borrar: Los productos de cocina/ }).click();
  await page.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(page.getByText(/^Todavía nada/)).toBeVisible();
  const { data } = await admin.from('lessons').select('id').eq('user_id', user_id).throwOnError();
  expect(data).toEqual([]);
});

test('"this is not right" asks whether to learn it, in other words if the person wants', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Leo');
  await page.goto(`/radar/${await pan(user_id, 'Batidora de mano', 99_900)}?open=wrong`);
  await page.getByRole('radio', { name: 'Aquí no se vende' }).check();
  await page.getByLabel('¿Qué debería saber? (opcional)').fill('Aquí todos usan licuadora.');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('¿Quieres que la app aprenda esto?')).toBeVisible();
  await page.getByRole('radio', { name: /Tenerlo siempre en cuenta/ }).check();
  await checkScreen(page, 'what the app could learn');
  await page.getByRole('button', { name: 'Cambiar las palabras' }).click();
  await page.getByLabel('Qué aprende').fill('De cocina, solo lo que reemplaza a la licuadora');
  await checkScreen(page, 'saying it in other words');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await page.getByRole('button', { name: 'Que lo aprenda' }).click();
  await expect(page.getByText(/^Aprendido/)).toBeFocused();
  await page.goto('/more/learned');
  await expect(page.getByRole('heading', { name: 'De cocina, solo lo que reemplaza a la licuadora' })).toBeVisible();
});
