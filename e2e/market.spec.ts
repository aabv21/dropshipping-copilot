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
  await pick(page, '¿Y en Colombia?', 'Igual');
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

  // Read again from the database, not from what this page remembers.
  const { count } = await admin.from('observations').select('*', { count: 'exact', head: true }).eq('user_id', id).throwOnError();
  expect(count).toBe(6);
  await page.reload();
  await expect(page.getByText('14 ofertas, entre')).toBeVisible();
  await page.getByRole('link', { name: 'Volver al radar' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Licuadora portátil' })).toContainText('Promete');

  await page.getByRole('link', { name: 'Licuadora portátil' }).click();
  await page.getByRole('link', { name: 'Cambiar los datos' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await checkScreen(page, 'the data of the product');
});
