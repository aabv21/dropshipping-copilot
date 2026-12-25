import { expect, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkedProduct, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

test('the ads of a product, from what it does to when to stop them', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  const product_id = await checkedProduct(id, 'Lámpara de luna', 27_000);
  await page.goto(`/radar/${product_id}`);
  await page.getByRole('link', { name: 'Preparar los anuncios' }).click();
  await page.getByLabel('¿Qué hace?').fill('Da una luz suave para la noche');
  await page.getByLabel('¿Qué es lo que más llama la atención al verlo?').fill('Con un toque pasa de blanco a naranja');
  await page.getByRole('group', { name: '¿Por dónde te compran?' }).getByLabel('WhatsApp').check();
  await page.getByRole('group', { name: '¿Pagan cuando les llega?' }).getByLabel('Sí').check();
  await page.getByRole('group', { name: '¿Cuántos días tarda en llegar?' }).getByLabel('3 a 5').check();
  await checkScreen(page, 'what the ads are made of');
  await page.getByRole('button', { name: 'Ver los tres anuncios' }).click();

  await expect(page.getByRole('heading', { name: 'Tres formas de contarlo' })).toBeFocused();
  await expect(page.getByText('Con un toque pasa de blanco a naranja. Da una luz suave para la noche. Pagas cuando te llega.')).toBeVisible();
  await checkScreen(page, 'the three ads');
  await page.getByRole('link', { name: 'Cambiarlo: El problema' }).click();
  await page.getByLabel('Lo que dice').fill('Cura el insomnio, solo hoy.');
  await expect(page.getByRole('heading', { name: 'Revisa 2 cosas antes de publicarlo' })).toBeVisible();
  await checkScreen(page, 'an ad with something to look at again');
  // Leaving is enough to save it: it is there after opening the app again.
  await page.getByRole('link', { name: 'Los tres anuncios' }).click();
  await expect(page.getByText('2 cosas por revisar')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Cura el insomnio, solo hoy.')).toBeVisible();

  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByLabel('¿Cuánto puedes perder, como máximo?')).toHaveValue('210.000');
  await expect(page.getByRole('heading', { name: /y menos de tres pedidos/ })).toBeVisible();
  await checkScreen(page, 'when to stop the ads');
});
