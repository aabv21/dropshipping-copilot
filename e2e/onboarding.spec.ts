import { expect, test } from '@playwright/test';

import { invite, removeInvited } from '../integration/stack.ts';
import { checkScreen, signIn } from './helpers.ts';

test.afterAll(removeInvited);

test('from the invitation to a budget of their own, and it is there after a reload', async ({ page }) => {
  await page.goto('/');
  await signIn(page, await invite());
  const next = page.getByRole('button', { name: 'Seguir' });

  await expect(page.getByRole('heading', { name: '¿Dónde vendes?' })).toBeVisible();
  await checkScreen(page, 'country');
  // One narrow column, however wide the screen.
  expect((await page.getByRole('main').boundingBox())?.width).toBeLessThanOrEqual(544);
  await next.click();

  await expect(page.getByText(/^Sugerencia, 200 dólares a la tasa oficial/)).toBeVisible();
  await checkScreen(page, 'budget');
  await page.getByLabel('Presupuesto del mes').fill('1.5');
  await next.click();
  await expect(page.getByRole('alert')).toContainText('Escribe el monto en pesos, sin centavos');
  await page.getByLabel('Presupuesto del mes').fill('$ 1.200.000');
  await page.getByLabel(/^Lo máximo que puedes perder/).fill('300000');
  await expect(page.getByText('4 pruebas')).toBeVisible();
  await next.click();

  await page.getByLabel('WhatsApp').check();
  await checkScreen(page, 'channels');
  await page.reload();
  await expect(page.getByRole('heading', { name: '¿Por dónde vendes, o piensas vender?' })).toBeVisible();
  await page.getByLabel('WhatsApp').check();
  await next.click();

  await page.getByRole('group', { name: 'Me gusta vender' }).getByLabel('Hogar').check();
  await page.getByRole('group', { name: 'Nunca quiero vender' }).getByLabel('Salud').check();
  await checkScreen(page, 'niches');
  await next.click();

  await page.getByLabel(/^Estoy empezando/).check();
  await checkScreen(page, 'experience');
  await page.getByRole('button', { name: 'Terminar' }).click();

  await expect(page.getByRole('heading', { name: 'Tu negocio' })).toBeVisible();
  await expect(page.getByText('4 pruebas')).toBeVisible();
  await checkScreen(page, 'home');

  await page.getByRole('link', { name: 'Cambiar presupuesto' }).click();
  const panel = page.getByRole('dialog', { name: 'Cambiar presupuesto' });
  await panel.getByLabel('Presupuesto del mes').fill('900.000');
  await checkScreen(page, 'budget panel');
  await panel.getByRole('button', { name: 'Guardar presupuesto' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('row', { name: 'Presupuesto del mes' })).toContainText('900.000');
  await checkScreen(page, 'more');

  await page.goto('/');
  await expect(page.getByText('3 pruebas')).toBeVisible();
});
