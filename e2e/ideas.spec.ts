import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkedProduct, checkScreen, dayAgo } from './helpers.ts';

test.afterAll(removeInvited);

test('a list that was copied says what is new since last week, and one of its names becomes a product to check', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  await checkedProduct(user_id, 'Lámpara de luna', 27_000);
  await admin.from('idea_lists').insert({ user_id, page: 'mercadolibre', day: dayAgo(7), names: ['Termo digital', 'lampara de luna'] }).throwOnError();

  await page.goto('/radar');
  await page.getByRole('link', { name: 'Pegar una lista' }).click();
  const panel = page.getByRole('dialog', { name: 'Pegar una lista' });
  await panel.getByLabel('¿De qué página es?').selectOption('Mercado Libre');
  await panel.getByLabel('La lista, con un nombre en cada renglón').fill([
    'Las búsquedas que más crecieron', ...['Rodillo quitapelos para mascotas de pelo largo y corto', 'Mini impresora térmica', 'Termo digital', 'Lámpara de luna', 'Gafas de sol'].flatMap((name, at) => [`${String(at + 1)}º`, 'MAYOR CRECIMIENTO', name]),
  ].join('\n'));
  await expect(panel.getByText('6 nombres')).toBeVisible();
  await checkScreen(page, 'pasting a list');
  await panel.getByRole('button', { name: 'Ver qué es nuevo' }).click();
  await expect(panel).toBeHidden();

  const list = page.locator('section.card').filter({ has: page.getByRole('heading', { name: 'Mercado Libre' }) });
  await expect(list).toContainText('4 son nuevos desde el');
  await expect(list).toContainText('1 de la lista ya está en tu radar.');
  await list.getByText('Ver los otros 2').click();
  await expect(list.getByRole('link', { name: 'Verlo: Lámpara de luna' })).toBeVisible();
  await checkScreen(page, 'what is new in a list');

  // Read again from the database, and compared again.
  await page.reload();
  await expect(list).toContainText('4 son nuevos desde el');
  await list.getByRole('link', { name: 'Revisarlo: Mini impresora térmica' }).click();
  const form = page.getByRole('dialog', { name: 'Revisar un producto' });
  await expect(form.getByLabel('Nombre del producto')).toHaveValue('Mini impresora térmica');
  await form.getByLabel('Cómo se llama en inglés').fill('Mini thermal printer');
  await form.getByLabel('Tipo de producto').selectOption('Electrónica');
  await checkScreen(page, 'checking a name of a list');
  await form.getByRole('button', { name: 'Empezar la revisión' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mini impresora térmica' })).toBeVisible();
  await page.goto('/radar?list=ideas');
  await expect(list).toContainText('2 de la lista ya están en tu radar.');

  await list.getByRole('button', { name: 'Borrar la lista: Mercado Libre' }).click();
  await list.getByRole('button', { name: 'Sí, borrarla' }).click();
  await expect(list).toContainText('Es la primera de esta página.');
  await expect.poll(async () => (await admin.from('idea_lists').select('day').eq('user_id', user_id).throwOnError()).data).toEqual([{ day: dayAgo(7) }]);
});
