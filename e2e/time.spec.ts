import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

test('the timer survives closing the app, and what it counted is saved once and can be deleted', async ({ page, context }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const minutesSaved = async () => (await admin.from('time_entries').select('minutes').eq('user_id', user_id).throwOnError()).data.map(({ minutes }) => minutes);
  await page.goto('/ledger/numbers');
  await page.getByRole('link', { name: 'Registrar tiempo' }).click();
  await checkScreen(page, 'record time');
  await goOffline(page);
  await page.getByRole('button', { name: 'Empezar a contar' }).click();
  await expect(page.getByRole('timer')).toHaveText('0:00');

  // As if it had started 95 minutes ago: nobody waits that long for a test.
  await page.evaluate(() => {
    const timer = JSON.parse(localStorage.getItem('timer') ?? '{}') as { from: number };
    localStorage.setItem('timer', JSON.stringify({ ...timer, from: timer.from - 95 * 60_000 }));
  });
  await page.close();
  const back = await context.newPage();
  await back.goto('/ledger/numbers');
  await back.getByRole('link', { name: /^Contando desde/ }).click();
  await expect(back.getByRole('timer')).toHaveText('1:35');
  await back.getByRole('button', { name: 'Parar y guardar' }).click();
  await expect(back.getByRole('alert')).toContainText('no hay conexión');
  await expect(back.getByRole('dialog').getByText('Falta guardar 1 h 35 min')).toBeVisible();

  await context.setOffline(false);
  await back.getByRole('button', { name: 'Parar y guardar' }).click();
  await expect(back.getByRole('dialog')).toHaveCount(0);
  expect(await minutesSaved()).toEqual([95]);
  await back.getByRole('link', { name: 'Registrar tiempo' }).click();
  await back.getByRole('button', { name: /^Borrar 1 h 35 min/ }).click();
  await checkScreen(back, 'delete time');
  await back.getByRole('button', { name: 'Sí, borrar' }).click();
  await expect(back.getByText(/^Lo que registraste/)).toHaveCount(0);
  expect(await minutesSaved()).toEqual([]);
});
