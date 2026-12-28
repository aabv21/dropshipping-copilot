import { expect, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

const daysAgo = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));

test('a sale is followed from the day it is ordered until it arrives, comes back, and is taken back', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Cuentas' }).click();
  await page.getByRole('link', { name: 'Registrar', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Registrar un movimiento' });
  await form.getByLabel('Venta').check();
  await form.getByLabel('Cuánto paga el cliente').fill('89.900');
  await form.getByLabel('Qué vendiste').selectOption('Agregar un producto…');
  await form.getByLabel('Nombre del producto').fill('Cepillo de vapor');
  await form.getByLabel('En camino').check();
  await form.getByLabel('Qué día lo pidieron').fill(daysAgo(9));
  await form.getByLabel('Qué día salió').fill(daysAgo(8));
  await form.getByLabel('Guía o nota (opcional)').fill('Guía 48102');
  await checkScreen(page, 'sale form');
  await form.getByRole('button', { name: 'Guardar venta' }).click();

  // From the entries it goes to the orders, and closing the panel must not bring it back.
  const late = page.getByRole('heading', { name: '¿Qué pasó con este pedido?' });
  await expect(late).toBeVisible();
  await expect(page).toHaveURL('/ledger/orders');
  await expect(page.getByText(/^Salió hace 8 días, el .*\. Guía 48102$/)).toBeVisible();
  await checkScreen(page, 'orders');

  await page.getByRole('button', { name: 'Llegó' }).click();
  await expect(page.getByText('Cepillo de vapor: llegó hoy.')).toBeInViewport({ ratio: 1 });
  await page.getByRole('link', { name: 'Movimientos' }).click();
  const cameIn = page.getByRole('row', { name: /^Entró/ });
  await expect(cameIn).toContainText('89.900');

  await page.getByRole('link', { name: 'Venta entregada' }).click();
  await page.getByRole('link', { name: 'Ver el pedido' }).click();
  const order = page.getByRole('dialog', { name: 'Cepillo de vapor' });
  await order.getByRole('button', { name: 'Agregar un costo' }).click();
  const cost = page.getByRole('dialog', { name: 'Agregar un costo' });
  await cost.getByLabel('Producto', { exact: true }).check();
  await cost.getByLabel('Cuánto').fill('28.000');
  await cost.getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(order.getByRole('row', { name: /^Te dejó/ })).toContainText('61.900');
  await checkScreen(page, 'one order');

  await order.getByRole('button', { name: 'Volvió' }).click();
  const back = page.getByRole('dialog', { name: 'El pedido volvió' });
  await back.getByLabel('¿Cuánto te cobraron por devolverlo?').fill('9.000');
  await checkScreen(page, 'an order that came back');
  await back.getByRole('button', { name: 'Guardar ese costo' }).click();
  await expect(back).toHaveCount(0);

  // The sale stays, because it happened, and the refund goes out with the two costs.
  await page.getByRole('link', { name: 'Movimientos' }).click();
  await expect(cameIn).toContainText('89.900');
  await expect(page.getByRole('row', { name: /^Salió/ })).toContainText('126.900');

  await page.getByRole('link', { name: 'Pedidos' }).click();
  await page.getByRole('link', { name: 'Ver el que terminó' }).click();
  await checkScreen(page, 'finished orders');
  await page.getByRole('link', { name: 'Cepillo de vapor' }).click();
  await back.getByRole('button', { name: 'Me equivoqué, no volvió' }).click();
  await expect(back).toHaveCount(0);
  await expect(page.getByText(/^Llegó hoy/)).toBeVisible();
});
