import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const dayAgo = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));

/** A product with everything looked up and its numbers done. */
async function checkedProduct(user_id: string, name: string, cost: number) {
  const product_id = crypto.randomUUID();
  await admin.from('products').insert({ id: product_id, user_id, name }).throwOnError();
  await admin.from('product_checks').insert({
    user_id, product_id, niche: 'car', origin: 'US', q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'no', q_permit: 'no', q_brand: 'no',
    price: 119_900, cost, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88,
  }).throwOnError();
  const look = (row: object) => ({ user_id, product_id, day: dayAgo(0), trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row });
  await admin.from('observations').insert([
    look({ source: 'trends_origin', country: 'US', trend: 'up' }), look({ source: 'trends_here', country: 'CO', trend: 'up' }), look({ source: 'amazon', country: 'US', rank: 'best' }),
    look({ source: 'tiktok', country: 'US', found: true }), look({ source: 'offers_here', country: 'CO', offers: 14, low: 79_900, high: 139_900 }), look({ source: 'ads_here', country: 'CO', ads: 9 }),
  ] as never).throwOnError();
  return product_id;
}

test('a test from its first day to its result, with a sale on the way', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  const product_id = await checkedProduct(id, 'Aspiradora para carro', 27_000);
  await page.goto(`/radar/${product_id}`);
  await page.getByRole('link', { name: 'Empezar una prueba' }).click();
  await expect(page.getByLabel('¿Cuánto puedes perder, como máximo?')).toHaveValue('210.000');
  await checkScreen(page, 'starting a test');
  await page.getByRole('button', { name: 'Empezar la prueba' }).click();

  await expect(page.getByText('Aún es pronto')).toBeVisible();
  await page.getByLabel('¿Cuánto gastaste hoy?').fill('26.000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/Anotaste \$\s26\.000/)).toBeVisible();
  await checkScreen(page, 'a test on its first day');

  await page.getByRole('link', { name: 'Registrar un pedido' }).click();
  const sale = page.getByRole('dialog');
  await expect(sale.getByLabel('Qué vendiste')).toHaveValue(product_id);
  await sale.getByLabel('Cuánto paga el cliente').fill('119.900');
  await sale.getByLabel('En camino').check();
  await sale.getByRole('button', { name: 'Guardar venta' }).click();
  await expect(sale).toBeHidden();

  await page.goto(`/radar/${product_id}`);
  await expect(page.getByText(/Llevas \$\s26\.000 y 1 pedido/)).toBeVisible();
  await page.getByLabel('¿Gastaste algo más hoy?').fill('184.000');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Llegaste a tu límite' })).toBeVisible();
  await checkScreen(page, 'the limit of a test');

  await page.goto('/');
  await page.getByRole('link', { name: 'Avisos 1 nuevo' }).click();
  await expect(page.getByText(/Es hora de apagar los anuncios/)).toBeVisible();
  await checkScreen(page, 'the notices');
  await page.getByRole('link', { name: 'Elegir qué me avisa' }).click();
  await page.getByLabel('Cómo me fue en la semana').check();
  await checkScreen(page, 'choosing what to be told');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('link', { name: 'Aspiradora para carro: llegó a su límite' }).click();
  await page.getByRole('button', { name: 'Ya los apagué' }).click();
  await expect(page.getByText('Falta 1 pedido por llegar o volver.')).toBeVisible();
  await checkScreen(page, 'a test waiting for its orders');

  await page.getByRole('link', { name: 'Revisar pedidos' }).click();
  await page.getByRole('button', { name: 'Llegó' }).click();
  await expect(page.getByText('Aspiradora para carro: llegó hoy.')).toBeVisible();
  await page.goto(`/radar/${product_id}`);
  // 119.900 came in; the product, the shipping and the fee come from its numbers, and 210.000 went on ads.
  await expect(page.getByText(/^\$\s136\.500$/).first()).toBeVisible();
  await expect(page.getByText('No funcionó')).toBeVisible();
  await checkScreen(page, 'a test that lost');
  await page.getByRole('radio', { name: 'El anuncio' }).check();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  // Reloading before it is saved would cancel it.
  await expect(page.getByText('Dijiste: El anuncio.')).toBeFocused();
  await page.reload();
  await expect(page.getByText('Dijiste: El anuncio.')).toBeVisible();
});

test('one the app does not advise says so, and what is not right can be told', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Leo');
  await page.goto(`/radar/${await checkedProduct(id, 'Humidificador', 60_000)}`);
  await page.getByRole('link', { name: 'Probarlo de todas formas' }).click();
  await expect(page.getByText('La app aconseja esperar.')).toBeVisible();
  await checkScreen(page, 'starting a test the app does not advise');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('link', { name: 'Esto no me cuadra' }).click();
  await page.getByRole('radio', { name: 'Los costos' }).check();
  await checkScreen(page, 'what is not right');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText(/Quedó guardado/)).toBeVisible();
  const { data } = await admin.from('corrections').select('about, snapshot').eq('user_id', id).throwOnError();
  expect(data).toMatchObject([{ about: 'costs', snapshot: { verdict: 'wait' } }]);
});

test('a winner gets money of its own', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Sol');
  const product_id = await checkedProduct(user_id, 'Organizador', 27_000);
  await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id, loss_limit: 210_000, daily: 35_000, started_on: dayAgo(16), stopped_on: dayAgo(10), verdict: 'test', snapshot: {} }).throwOnError();
  const orders = Array.from({ length: 12 }, () => ({ id: crypto.randomUUID(), user_id, product_id, units: 1, amount_minor: 119_900, state: 'delivered', placed_on: dayAgo(15), shipped_on: dayAgo(14), delivered_on: dayAgo(9) }));
  await admin.from('orders').insert(orders).throwOnError();
  const entry = (row: { type: string; amount_minor: number; day: string; order_id?: string }) => ({ id: crypto.randomUUID(), user_id, product_id, currency: 'COP', main_minor: row.amount_minor, order_id: null, ...row });
  await admin.from('ledger_entries').insert([
    ...orders.map(({ id: order_id }) => entry({ type: 'sale', amount_minor: 119_900, day: dayAgo(9), order_id })), entry({ type: 'ad_spend', amount_minor: 210_000, day: dayAgo(12) }),
  ]).throwOnError();
  await page.goto(`/radar/${product_id}`);
  await expect(page.getByText('Ganó')).toBeVisible();
  await checkScreen(page, 'a test that won');
  await page.getByRole('button', { name: 'Poner otra' }).click();
  await page.getByLabel('¿Cuánto puede gastar al mes en publicidad?').fill('300.000');
  await page.getByRole('button', { name: 'Guardar esa cifra' }).click();
  await expect(page.getByText(/hasta \$\s300\.000 al mes/)).toBeFocused();
  await page.reload();
  await expect(page.getByText(/hasta \$\s300\.000 al mes/)).toBeVisible();
  await checkScreen(page, 'a winner with money of its own');

  const second = await checkedProduct(user_id, 'Aspiradora para carro', 27_000);
  await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id: second, loss_limit: 210_000, daily: 35_000, started_on: dayAgo(1), verdict: 'test', snapshot: {} }).throwOnError();
  await page.goto('/radar?list=tests');
  await expect(page.getByRole('heading', { name: 'Terminadas' })).toBeVisible();
  await checkScreen(page, 'the list of the tests');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Tus pruebas' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Apartado para la prueba en marcha/ })).toContainText('210.000');
  await checkScreen(page, 'Home with a test under way');
  // It began yesterday, and nobody wrote what it spent.
  await page.getByRole('link', { name: 'Anotar los días que faltan: Aspiradora para carro' }).click();
  await expect(page.getByLabel('Qué día')).toHaveValue(dayAgo(1));
  await checkScreen(page, 'a test with a day nobody wrote');
  await page.getByRole('button', { name: 'Ya está todo anotado' }).click();
  await expect(page.getByRole('heading', { name: '¿Cómo va la prueba?' })).toBeFocused();
  await expect(page.getByLabel('¿Cuánto gastaste hoy?')).toBeVisible();
});
