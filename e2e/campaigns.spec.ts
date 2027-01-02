import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { claudeSays } from '../supabase/functions/_shared/assistant/__tests__/sample.ts';
import { arriveSignedIn, checkedProduct, checkScreen, dayAgo, NO_WORKER, withAssistant } from './helpers.ts';

test.use(NO_WORKER);
test.afterAll(removeInvited);

test('the ads of a product, from what it does to turning off the one that doesn’t sell', async ({ page }) => {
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
  await page.getByRole('button', { name: 'Seguir' }).click();

  await expect(page.getByRole('heading', { name: 'Publícalos', exact: true })).toBeFocused();
  await expect(page.getByText('Hola, me interesa: Lámpara de luna (anuncio 1)')).toBeVisible();
  await checkScreen(page, 'what to put in Meta');
  await page.getByRole('link', { name: 'En TikTok' }).click();
  await expect(page.getByText(/entre los 3 no pases de \$\s210\.000/)).toBeVisible();
  await checkScreen(page, 'what to put in TikTok');
  await page.getByRole('link', { name: 'En Meta' }).click();
  await page.getByRole('link', { name: 'Ya los publiqué' }).click();
  await expect(page.getByLabel('¿Qué día empezaron a salir?')).toHaveValue(dayAgo(0));
  await checkScreen(page, 'the test of the ads begins');
  await page.getByRole('button', { name: 'Empezar la prueba' }).click();
  await expect(page.getByRole('heading', { name: '¿Cómo va la prueba?' })).toBeVisible();
  // What was published is what the campaign keeps, with the id of its test.
  const { data: [campaign] } = await admin.from('campaigns').select('id, ads(number, text)').eq('user_id', id).order('number', { referencedTable: 'ads' }).throwOnError();
  const { data: tests } = await admin.from('product_tests').select('id').eq('user_id', id).throwOnError();
  expect(tests).toEqual([{ id: campaign?.id }]);
  expect(campaign?.ads.map(({ text }) => text)[0]).toBe('Cura el insomnio, solo hoy.');
  expect(campaign?.ads).toHaveLength(3);

  // An order says which ad it came from. Seven more came the same way.
  await page.goto(`/ledger/orders?open=new&product=${product_id}`);
  await page.getByLabel('Cuánto paga el cliente').fill('99.900');
  await page.getByRole('group', { name: '¿De qué anuncio llegó?' }).getByLabel('1. El problema').check();
  await checkScreen(page, 'an order with the ad it came from');
  await page.getByRole('button', { name: 'Guardar venta' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await admin.from('orders').insert([2, 2, 2, 2, 2, 2, 3].map((ad_number) => ({ id: crypto.randomUUID(), user_id: id, product_id, units: 1, amount_minor: 99_900, placed_on: dayAgo(0), campaign_id: campaign?.id ?? null, ad_number }))).throwOnError();

  await page.goto(`/radar/${product_id}`);
  await page.getByRole('link', { name: 'Los anuncios', exact: true }).click();
  await expect(page.getByText('Aún no se sabe')).toBeVisible();
  await page.getByRole('link', { name: 'Escribir los números' }).click();
  for (const [ad, spent, chats] of [['1. El problema', '95.000', '9'], ['2. Verlo en acción', '72.000', '14'], ['3. La confianza', '29.000', '4']] as const) {
    await page.getByRole('group', { name: ad }).getByLabel('Importe gastado').fill(spent);
    await page.getByRole('group', { name: ad }).getByLabel('Conversaciones').fill(chats);
  }
  await expect(page.getByText(/faltan \$\s196\.000 por anotar/)).toBeVisible();
  await checkScreen(page, 'the numbers of Meta');
  await page.getByRole('button', { name: 'Guardar y anotar lo que falta' }).click();
  await expect(page.getByRole('heading', { name: 'Apaga «El problema»' })).toBeVisible();
  await checkScreen(page, 'which ad sells');
  await page.getByRole('button', { name: 'Ya lo apagué' }).click();
  await expect(page.getByRole('heading', { name: '¿Cuál funciona mejor?' })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Sigue prendido' })).toBeVisible();
  const { data: entries } = await admin.from('ledger_entries').select('type, amount_minor, day').eq('user_id', id).eq('type', 'ad_spend').throwOnError();
  expect(entries).toEqual([{ type: 'ad_spend', amount_minor: 196_000, day: dayAgo(0) }]);

  // The same, from the file that Meta exports.
  await page.goto('/ledger/import?what=ads');
  const file = ['Nombre del anuncio,Día,Importe gastado (COP),Resultados', ...[[1, 96_000], [2, 80_000], [3, 30_000]].map(([n, spent]) => `"Lámpara de luna, anuncio ${String(n)}",${dayAgo(0)},${String(spent)},9`), `video nuevo,${dayAgo(1)},5000,1`].join('\n');
  await page.getByLabel('Elegir el archivo').setInputFiles({ name: 'anuncios.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
  await page.getByRole('button', { name: 'Seguir' }).click();
  await expect(page.getByText('No lo reconoce')).toBeVisible();
  await page.getByRole('combobox', { name: '¿De qué producto es?: video nuevo' }).selectOption('Lámpara de luna');
  await expect(page.getByText('El día de hoy no se trae')).toBeVisible();
  await checkScreen(page, 'what the file of Meta brings');
  await page.getByRole('button', { name: 'Anotar 1 día' }).click();
  await expect(page.getByRole('heading', { name: 'Listo: se anotó 1 día de publicidad' })).toBeFocused();
  await page.getByRole('link', { name: 'Ver los anuncios' }).click();
  await expect(page.getByText('$ 80.000, 9 conversaciones, 6 pedidos.')).toBeVisible();
});

test('the assistant writes the ads, and they are used only when the person says so', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const product_id = await checkedProduct(user_id, 'Lámpara de luna', 27_000);
  const id = crypto.randomUUID();
  await admin.from('campaigns').insert({ id, user_id, product_id, problem: 'A los niños les cuesta dormir con la luz apagada', does: 'Da una luz suave para la noche', seen: 'Con un toque pasa de blanco a naranja', channel: 'whatsapp', on_delivery: true, arrives: '3-5' }).throwOnError();
  const kept = async () => (await admin.from('ads').select('number, text, written_by').eq('campaign_id', id).order('number').throwOnError()).data;
  const [moon, touch] = ['A la hora de dormir, una luna de luz suave en la mesa de noche.', 'Un toque y es blanca. Otro toque y es naranja.'];
  await withAssistant(page, [claudeSays({ type: 'text', text: JSON.stringify({
    problem: { text: moon, title: 'Una luna en la mesa de noche' }, seen: { text: touch, title: 'Tócala y cambia de color' }, trust: { text: 'Resiste el agua. La pagas cuando te llega.', title: 'Lámpara de luna' },
  }) })], { judge: { added_problem: 0.02, added_seen: 0.03, added_trust: 0.93 } });

  await page.goto(`/radar/${product_id}/ads?step=2`);
  await page.getByRole('link', { name: 'Que los escriba el asistente' }).click();
  const sheet = page.getByRole('dialog', { name: 'Que los escriba el asistente' });
  await expect(sheet).toContainText('Te quedan 2 de 2 este mes.');
  await checkScreen(page, 'what is sent to have the ads written');
  await sheet.getByRole('button', { name: 'Escribirlos' }).click();
  await expect(page.getByRole('heading', { name: 'Esto escribió el asistente' })).toBeFocused();
  await expect(page.getByText(moon)).toBeVisible();
  await expect(page.getByText('Resiste el agua')).toHaveCount(0);
  await checkScreen(page, 'what the assistant wrote');
  expect(await kept()).toEqual([]);

  // There are few a month: closing the app doesn't lose them.
  await page.waitForTimeout(1_500);
  await page.reload();
  await expect(page.getByText(moon)).toBeVisible();
  await page.getByRole('link', { name: 'Cambiarlo: El problema' }).click();
  await page.getByRole('dialog').getByLabel('Lo que dice').fill('Una luna\npara dormir.');
  await checkScreen(page, 'changing an ad before using it');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  // What is copied has its lines, so what is seen has them too.
  await expect.poll(() => page.locator('.draft .adview > p').first().innerText()).toBe('Una luna\npara dormir.');
  await page.getByRole('link', { name: 'Esto no me cuadra: Verlo en acción' }).click();
  await checkScreen(page, 'what the assistant got wrong');
  await page.getByRole('dialog').getByLabel('¿Qué debería saber? (opcional)').fill('Es amarilla');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Quedó guardado, y ese no se usa. Sigue el tuyo.')).toBeFocused();
  expect((await admin.from('corrections').select('about, note').eq('user_id', user_id).throwOnError()).data).toEqual([{ about: 'ad', note: 'Es amarilla' }]);
  await page.getByRole('button', { name: 'Usar este' }).click();
  await expect(page.getByText('Listo: ya son tus anuncios.')).toBeFocused();
  expect(await kept()).toEqual([{ number: 1, text: 'Una luna\npara dormir.', written_by: 'person' }]);
});

test('with no ads left this month it says until when, and theirs are still there', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const product_id = await checkedProduct(user_id, 'Lámpara de luna', 27_000);
  await admin.from('campaigns').insert({ id: crypto.randomUUID(), user_id, product_id, does: 'Da una luz suave para la noche', channel: 'whatsapp', on_delivery: true, arrives: '3-5' }).throwOnError();
  await withAssistant(page, [], { status: { drafts_used: 2, drafts_again_on: '2099-01-01' } });
  await page.goto(`/radar/${product_id}/ads?step=2`);
  await page.getByRole('link', { name: 'Que los escriba el asistente' }).click();
  await expect(page.getByRole('dialog')).toContainText('Ya lo usaste 2 veces');
  await checkScreen(page, 'no ads left');
  await page.getByRole('link', { name: 'Seguir con los míos' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'La confianza' })).toBeVisible();
});
