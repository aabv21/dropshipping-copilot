import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { adRow, campaignRow, LAMP, withLamp } from '../../test/lamp.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { testRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const DAY = '¿Qué día empezaron a salir?';
const ready = (row: Parameters<typeof campaignRow>[0] = {}, check: Parameters<typeof withLamp>[0] = {}) => {
  const server = withLamp(check);
  server.campaigns = [campaignRow({ loss_limit: 210_000, daily: 35_000, ...row })];
  return server;
};

test('each thing to write in Meta is copied as it is, in the order that Meta asks for it', async () => {
  ready();
  userEvent.setup();
  open('/radar/p-lamp/ads');
  await title('Publícalos');
  expect(screen.getByText('Paso 4 de 4')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Abrir Meta' })).toHaveAttribute('href', 'https://adsmanager.facebook.com/');
  const page = plain(screen.getByRole('main').textContent);
  for (const said of ['Interacción', 'WhatsApp', '$ 210.000', '23 de diciembre', '28 de diciembre', 'Colombia', 'Elige «total» y no «diario»']) expect(page).toContain(said);
  for (const [button, value] of [
    ['Copiar: Nombre de la campaña', 'Lámpara de luna, prueba 1'],
    // No dots: Meta in English would read them as cents.
    ['Copiar: Presupuesto total', '210000'],
    ['Copiar: Nombre del anuncio 2', 'Lámpara de luna, anuncio 2'],
    ['Copiar: Texto del anuncio 2', 'Con un toque pasa de blanco a naranja. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.'],
    ['Copiar: Título del anuncio 2', 'Lámpara de luna por $ 99.900'],
    ['Copiar: Primer mensaje del cliente 2', 'Hola, me interesa: Lámpara de luna (anuncio 2)'],
    ['Copiar: Para WhatsApp', '¡Hola! Cuesta $ 99.900. Pagas cuando te llega, en 3 a 5 días. Para enviártelo necesito tu nombre, tu dirección y tu ciudad.'],
  ] as const) {
    await userEvent.click(screen.getByRole('button', { name: button, hidden: true }));
    await waitFor(async () => { await expect(navigator.clipboard.readText()).resolves.toBe(value); });
  }
  expect(screen.getAllByText('Copiado.').length).toBeGreaterThan(0);
});

test('when the browser does not let it copy, the text is left selected to copy it by hand', async () => {
  ready();
  userEvent.setup();
  open('/radar/p-lamp/ads');
  await title('Publícalos');
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('not allowed'));
  await press('Copiar: Nombre de la campaña');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo copiar.');
  expect(String(getSelection())).toBe('Lámpara de luna, prueba 1');
});

test('an ad left out is not there, and with a shop there are no messages', async () => {
  ready({ channel: 'shop', ads: [adRow({ number: 3, angle: 'trust', used: false })] });
  open('/radar/p-lamp/ads');
  await title('Publícalos');
  const page = plain(screen.getByRole('main').textContent);
  expect(page).toContain('Ventas');
  expect(page).toContain('Crea los dos anuncios');
  expect(page).not.toContain('anuncio 3');
  expect(page).not.toContain('Primer mensaje');
  expect(page).not.toContain('Para WhatsApp');
  expect(page).toContain('El enlace');
});

test('in TikTok each video is promoted by itself, and among them they never go over the limit', async () => {
  ready();
  userEvent.setup();
  const router = open('/radar/p-lamp/ads');
  await title('Publícalos');
  await userEvent.click(screen.getByRole('link', { name: 'En TikTok' }));
  await title('Publícalos');
  expect(screen.getByRole('link', { name: 'En TikTok' })).toHaveAttribute('aria-current', 'page');
  const page = plain(screen.getByRole('main').textContent);
  for (const said of ['Publica un video por cada anuncio', '«Promocionar»', 'Conseguir clientes potenciales', 'Otras aplicaciones de mensajería', '$ 70.000', '6 días', 'mira que entre los 3 no pases de $ 210.000', 'Colombia', 'queda como saldo en TikTok', 'TikTok no ofrece WhatsApp en todas las cuentas.', 'Toca «Pagar».', '«Crea tu propia versión»', 'De 18 años en adelante']) expect(page).toContain(said);
  expect(page).not.toContain('píxel');
  expect(page).not.toContain('Primer mensaje');
  for (const [button, value] of [
    ['Copiar: Texto escrito sobre el video 2', 'Lámpara de luna por $ 99.900'],
    ['Copiar: Descripción del video 2', 'Con un toque pasa de blanco a naranja. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.'],
    ['Copiar: Presupuesto de cada video', '70000'],
  ] as const) {
    await userEvent.click(screen.getByRole('button', { name: button, hidden: true }));
    await waitFor(async () => { await expect(navigator.clipboard.readText()).resolves.toBe(value); });
  }

  // Saying that they are out, or closing it, doesn't change the place.
  await userEvent.click(screen.getByRole('link', { name: 'Ya los publiqué' }));
  await userEvent.click(within(await screen.findByRole('dialog', { name: 'Empezar la prueba' })).getByRole('button', { name: 'Cerrar' }));
  expect(router.state.location.search).toBe('?step=4&on=tiktok');
});

test('in TikTok, with a shop they go to its page, and with one video there is nothing to share out', async () => {
  ready({ channel: 'shop', ads: [adRow({ number: 2, angle: 'seen', used: false }), adRow({ number: 3, angle: 'trust', used: false })] });
  open('/radar/p-lamp/ads?step=4&on=tiktok');
  await title('Publícalos');
  const page = plain(screen.getByRole('main').textContent);
  expect(page).toContain('Más visitas a tu página web');
  expect(page).toContain('Publica el video');
  expect(page).toContain('mira que no pase de $ 210.000');
  expect(page).not.toContain('Para WhatsApp');
  expect(page).not.toContain('mensajería');
});

test('publishing them starts the test on the day they came out, once, and the ads stay as they were published', async () => {
  const server = ready({ ads: [adRow({ number: 1, text: 'Lo escribí yo.' })] });
  open('/radar/p-lamp/ads');
  await userEvent.click(await screen.findByRole('link', { name: 'Ya los publiqué' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Empezar la prueba' }));
  const day = panel.getByLabelText(DAY);
  expect(day).toHaveValue('2026-12-23');
  expect(day).toHaveAttribute('max', '2026-12-23');
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-24');
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Elige hoy o un día anterior.');
  expect(server.tests).toEqual([]);
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-22');
  await userEvent.dblClick(panel.getByRole('button', { name: 'Empezar la prueba' }));

  expect(await screen.findByRole('heading', { name: '¿Cómo va la prueba?' })).toBeInTheDocument();
  expect(server.tests).toMatchObject([{ id: 'c-lamp', product_id: LAMP.id, started_on: '2026-12-22', loss_limit: 210_000, daily: 35_000, verdict: 'test' }]);
  expect(server.campaigns).toMatchObject([{ id: 'c-lamp', ads: [{ number: 1, text: 'Lo escribí yo.', written_by: 'person' }, { number: 2, title: 'Lámpara de luna por $ 99.900' }, { number: 3, used: true }] }]);
});

test('a lost answer can be tried again without starting two', async () => {
  const server = ready();
  open('/radar/p-lamp/ads?step=4&open=start');
  const panel = within(await screen.findByRole('dialog', { name: 'Empezar la prueba' }));
  server.loseAnswer = true;
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  expect(await panel.findByRole('alert')).toBeVisible();
  server.loseAnswer = false;
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  expect(server.tests).toHaveLength(1);
});

test('a day of the test before is not one to begin on: that money and those orders are of the other', async () => {
  const server = ready();
  server.tests = [testRow({ id: 'then', product_id: LAMP.id, started_on: '2026-12-10', stopped_on: '2026-12-20' })];
  open('/radar/p-lamp/ads?step=4&open=start');
  const panel = within(await screen.findByRole('dialog', { name: 'Empezar la prueba' }));
  const day = panel.getByLabelText(DAY);
  await userEvent.clear(day);
  await userEvent.type(day, '2026-12-19');
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Por la prueba anterior, elige el 20 de diciembre o un día después.');
  expect(server.tests).toHaveLength(1);
});

test('with another test under way it says which, and with an answer that is not "try it" it asks to be sure', async () => {
  const server = ready({}, { cost: 60_000 });
  server.products = [...server.products, { id: 'p-other', name: 'Taza que mezcla sola' }];
  server.checks = [...server.checks, ...server.checks.map((row) => ({ ...row, product_id: 'p-other' }))];
  server.tests = [testRow({ id: 'other', product_id: 'p-other', started_on: '2026-12-20', stopped_on: null })];
  open('/radar/p-lamp/ads?step=4&open=start');
  const panel = within(await screen.findByRole('dialog', { name: 'Empezar la prueba' }));
  expect(panel.getByText('También estás probando Taza que mezcla sola. Cada prueba gasta aparte.')).toBeVisible();
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  expect(panel.getByRole('alert')).toHaveTextContent('Marca que quieres probarlo de todas formas.');
  await userEvent.click(panel.getByRole('switch', { name: 'Quiero probarlo de todas formas' }));
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la prueba' }));
  await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
  expect(server.tests).toHaveLength(2);
});

test('an ad of the person that says another price is told before publishing it', async () => {
  ready({ ads: [adRow({ number: 1, text: 'Hoy por $ 89.900.' })] });
  open('/radar/p-lamp/ads');
  await title('Publícalos');
  const said = 'Dice $ 89.900, y el producto cuesta $ 99.900.';
  expect(plain(screen.getByRole('main').textContent)).toContain(said);
  await userEvent.click(screen.getByRole('link', { name: 'Cambiar los anuncios' }));
  await title('Tres formas de contarlo');
  expect((await card('El problema')).text()).toContain(said);
});
