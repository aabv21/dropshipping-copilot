import { expect, type Page, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const pick = (page: Page, question: string | RegExp, answer: string) => page.getByRole('group', { name: question }).getByRole('radio', { name: answer, exact: true }).check();

test('from a name to an answer, and it is still there the next day', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Radar' }).click();
  await expect(page.getByRole('heading', { name: '¿Qué te gustaría vender?' })).toBeVisible();
  await checkScreen(page, 'radar, the first time');

  await page.getByLabel('Nombre del producto').fill('Licuadora portátil');
  await page.getByLabel('Cómo se llama en inglés').fill('Portable blender');
  await page.getByLabel('Tipo de producto').selectOption('Cocina');
  await page.getByRole('button', { name: 'Empezar la revisión' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Licuadora portátil' })).toBeVisible();
  await expect(page.getByText('Faltan datos')).toBeVisible();
  await checkScreen(page, 'the check, first step');

  const next = page.getByRole('button', { name: 'Guardar y seguir' });
  await pick(page, '¿Cómo va el interés en Estados Unidos?', 'Sube');
  await pick(page, '¿Y en tu país?', 'Igual');
  await next.click();
  await expect(page.getByRole('heading', { name: 'Amazon y TikTok' })).toBeFocused();
  await pick(page, '¿Sale en Amazon?', 'Entre lo más vendido');
  await pick(page, '¿Salen videos que lo venden en TikTok?', 'Sí');
  await next.click();
  await page.getByLabel('Cuántas ofertas salen').fill('14');
  await page.getByLabel('El precio más bajo').fill('79.900');
  await page.getByLabel('El precio más alto').fill('149.900');
  await checkScreen(page, 'the check, prices');
  await next.click();
  await page.getByLabel('Cuántos anuncios activos salen').fill('5');
  await next.click();
  for (const [question, answer] of [
    ['¿Se entiende en un video corto?', 'Sí'], ['¿Sirve para el clima y las casas de aquí?', 'Sí'], [/79\.900/, 'Sí'], ['¿Es grande, pesado o frágil?', 'No'],
    ['¿Lleva batería o viene en tallas?', 'Sí'], ['¿Es de salud, belleza, comida o para niños?', 'No'], ['¿Muestra una marca o un personaje conocido?', 'No'],
  ] as const) await pick(page, question, answer);
  await checkScreen(page, 'the check, questions');
  await page.getByRole('button', { name: 'Ver la respuesta' }).click();

  await expect(page.getByRole('heading', { name: '¿Vale la pena probarlo?' })).toBeFocused();
  await expect(page.getByText('Promete', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Por qué 86 de 100' })).toBeVisible();
  await checkScreen(page, 'the answer');

  await page.getByRole('link', { name: 'Hacer las cuentas' }).click();
  const numbers = page.getByRole('dialog', { name: 'Las cuentas de este producto' });
  for (const [label, amount] of [['A cuánto lo vendes', '119.900'], ['Cuánto te cuesta', '27.000'], ['Enviarlo', '14.600'], ['Si lo devuelven', '9.000'], ['Comisiones', '4.800']] as const) await numbers.getByLabel(label).fill(amount);
  await expect(numbers.getByText('17.985').first()).toBeVisible();
  await checkScreen(page, 'the numbers of the product');
  await numbers.getByRole('button', { name: 'Guardar las cuentas' }).click();
  // Until the panel closes, the answer is in it and behind it.
  await expect(numbers).toBeHidden();
  await expect(page.getByText('Pruébalo', { exact: true })).toBeVisible();
  await checkScreen(page, 'worth testing');
  await page.getByRole('link', { name: 'Mensaje al proveedor' }).click();
  await expect(page.getByLabel('Puedes cambiarlo antes de enviarlo')).toHaveValue(/Licuadora portátil/);
  await checkScreen(page, 'the message for the supplier');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  // The address changes a moment after the panel closes, and reloading before would open it again.
  await expect(page).not.toHaveURL(/open=/);

  // Read again from the database, not from what this page remembers.
  const { count } = await admin.from('observations').select('*', { count: 'exact', head: true }).eq('user_id', id).throwOnError();
  expect(count).toBe(6);
  await page.reload();
  await expect(page.getByText('14 ofertas, entre')).toBeVisible();
  await page.getByRole('link', { name: 'Volver al radar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Licuadora portátil' })).toContainText('Pruébalo');

  await page.getByRole('link', { name: 'Licuadora portátil', exact: true }).click();
  await page.getByRole('link', { name: 'Cambiar los datos' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await checkScreen(page, 'the data of the product');
});

test('a permit waits for the person, and a price that is too low says what would have to change', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Leo');
  const product_id = crypto.randomUUID();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  await admin.from('products').insert({ id: product_id, user_id, name: 'Corrector de postura' }).throwOnError();
  await admin.from('product_checks').insert({
    user_id, product_id, name_there: 'Posture corrector', niche: 'fitness', origin: 'US', q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'no', q_permit: 'yes', q_brand: 'no',
    price: 99_900, cost: 33_000, fees: 4_000, shipping: 14_600, back: 9_000, arrives: 70,
  }).throwOnError();
  const look = (row: object) => ({ user_id, product_id, day, trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row });
  await admin.from('observations').insert([
    look({ source: 'trends_origin', country: 'US', trend: 'up' }), look({ source: 'trends_here', country: 'CO', trend: 'up' }), look({ source: 'amazon', country: 'US', rank: 'best' }),
    look({ source: 'tiktok', country: 'US', found: true }), look({ source: 'offers_here', country: 'CO', offers: 26, low: 39_900, high: 139_900 }), look({ source: 'ads_here', country: 'CO', ads: 9 }),
  ] as never).throwOnError();
  await page.goto(`/radar/${product_id}`);
  await expect(page.getByRole('heading', { name: 'Averigua si necesita permiso' })).toBeVisible();
  await checkScreen(page, 'a permit to find out about');
  await page.getByRole('button', { name: 'Ya lo confirmé' }).click();
  await expect(page.getByText('Te sirve si lo consigues hasta en')).toContainText('20.500');
  await checkScreen(page, 'what would have to change');
});

test('with several products, the list says which to go for, and one put aside can come back', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Sol');
  await admin.from('profiles').update({ monthly_test_budget: 690_000, max_loss_per_test: 210_000 }).eq('user_id', user_id).throwOnError();
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const answers = { q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'no', q_permit: 'no', q_brand: 'no' };
  const costs = { price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 70 };
  for (const [name, check, offers] of [
    ['Aspiradora para carro', { ...answers, ...costs }, 14], ['Mini impresora térmica', { ...answers, ...costs, cost: 60_000 }, 60],
    ['Corrector de postura', { ...answers, q_permit: 'yes' }, 200], ['Rodillo quitapelos para mascotas', {}, null], ['Lámpara de luna', {}, null],
  ] as const) {
    const product_id = crypto.randomUUID();
    await admin.from('products').insert({ id: product_id, user_id, name }).throwOnError();
    await admin.from('product_checks').insert({ user_id, product_id, name_there: name, niche: 'home', origin: 'US', ...check }).throwOnError();
    if (offers === null) continue;
    const look = (row: object) => ({ user_id, product_id, day, trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row });
    await admin.from('observations').insert([
      look({ source: 'trends_origin', country: 'US', trend: 'up' }), look({ source: 'trends_here', country: 'CO', trend: 'up' }), look({ source: 'amazon', country: 'US', rank: 'best' }),
      look({ source: 'tiktok', country: 'US', found: true }), look({ source: 'offers_here', country: 'CO', offers, low: 79_900, high: 139_900 }), look({ source: 'ads_here', country: 'CO', ads: 9 }),
    ] as never).throwOnError();
  }

  await page.goto('/radar');
  const names = page.getByRole('main').getByRole('listitem').getByRole('heading', { level: 3 });
  await expect(names).toHaveText(['Aspiradora para carro', 'Mini impresora térmica', 'Corrector de postura', 'Lámpara de luna', 'Rodillo quitapelos para mascotas']);
  await expect(page.getByText('Para ti ahora')).toHaveCount(1);
  await checkScreen(page, 'the radar with several products');
  await page.getByLabel('Precio').selectOption('high');
  await expect(names).toHaveText(['Aspiradora para carro', 'Mini impresora térmica']);
  // Coming back from a product finds the same list.
  await page.getByRole('link', { name: 'Mini impresora térmica', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mini impresora térmica' })).toBeVisible();
  await page.goBack();
  await expect(names).toHaveCount(2);
  await checkScreen(page, 'the radar with a filter');
  await page.getByRole('button', { name: 'Quitar los filtros' }).click();

  await page.getByRole('link', { name: 'Corrector de postura', exact: true }).click();
  await page.getByRole('link', { name: 'No me interesa' }).click();
  await page.getByRole('radio', { name: 'No consigo proveedor' }).check();
  await checkScreen(page, 'why it is not for the person');
  await page.getByRole('button', { name: 'Pasarlo a Descartados' }).click();
  await expect(names).toHaveCount(4);

  // Read again from the database, the reason is still there.
  await page.goto('/radar?list=dismissed');
  await expect(page.getByText(/No consigo proveedor/)).toBeVisible();
  await checkScreen(page, 'the dismissed products');
  await page.getByRole('button', { name: 'Traer de vuelta: Corrector de postura' }).click();
  await expect(page.getByRole('heading', { name: 'Descartados' })).toBeFocused();
  await page.getByRole('link', { name: 'Tus productos (5)' }).click();
  await expect(names).toHaveCount(5);
});
