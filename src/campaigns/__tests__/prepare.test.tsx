import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { campaignRow, LAMP, withLamp } from '../../test/lamp.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { testRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const follow = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('link', { name })); };
const pick = async (question: string, answer: string) => { await userEvent.click(within(await screen.findByRole('group', { name: question })).getByRole('radio', { name: answer })); };
const type = async (label: string, text: string) => {
  const input = await screen.findByLabelText(label);
  await userEvent.clear(input);
  if (text !== '') await userEvent.type(input, text);
};
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const DOES = '¿Qué hace?';
const PAID = '¿Pagan cuando les llega?';

test('when the app says to try it, what comes next is the ads. Whoever has them starts the test as before', async () => {
  withLamp();
  open('/radar/p-lamp');
  expect(await screen.findByRole('link', { name: 'Preparar los anuncios' })).toHaveAttribute('href', '/radar/p-lamp/ads');
  await follow('Ya tengo anuncios');
  expect(await screen.findByRole('dialog', { name: 'Empezar una prueba' })).toBeVisible();
});

test('the app asks for what the ads need and says what is missing, one thing at a time', async () => {
  const server = withLamp();
  open('/radar/p-lamp/ads');
  await title('Cuéntale a la app de tu producto');
  expect(screen.getByText('Paso 1 de 4')).toBeVisible();
  await press('Ver los tres anuncios');
  expect(screen.getByRole('alert')).toHaveTextContent('Di qué hace el producto.');
  expect(screen.getByLabelText(DOES)).toHaveFocus();
  await type(DOES, 'Da una luz suave');
  for (const [missing, question, answer] of [['Di por dónde te compran.', '¿Por dónde te compran?', 'WhatsApp'], ['Di si pagan cuando les llega.', PAID, 'Sí'], ['Di cuántos días tarda en llegar.', '¿Cuántos días tarda en llegar?', '3 a 5']] as const) {
    await press('Ver los tres anuncios');
    expect(screen.getByRole('alert')).toHaveTextContent(missing);
    await pick(question, answer);
  }
  await press('Ver los tres anuncios');
  await waitFor(() => { expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tres formas de contarlo'); });
  expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  expect(server.campaigns).toMatchObject([{ product_id: LAMP.id, does: 'Da una luz suave', problem: '', channel: 'whatsapp', on_delivery: true, arrives: '3-5' }]);
});

test('what was typed is there after leaving, by any way out, and nothing typed leaves nothing behind', async () => {
  const server = withLamp();
  open('/radar/p-lamp/ads');
  await title('Cuéntale a la app de tu producto');
  await follow('Lámpara de luna');
  await follow('Preparar los anuncios');
  expect(server.campaigns).toEqual([]);
  await type(DOES, 'Da una luz');
  await pick(PAID, 'No');
  await follow('Inicio');
  await screen.findByRole('heading', { name: 'Tu negocio' });
  expect(server.campaigns).toMatchObject([{ does: 'Da una luz', on_delivery: false, arrives: null }]);
  await follow('Radar');
  await follow('Lámpara de luna');
  await follow('Preparar los anuncios');
  expect(await screen.findByLabelText(DOES)).toHaveValue('Da una luz');
  expect(screen.getByRole('radio', { name: 'No' })).toBeChecked();
});

test('with no connection the person is told before leaving, and can leave anyway', async () => {
  const server = withLamp();
  open('/radar/p-lamp/ads');
  await type(DOES, 'Da una luz');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await follow('Inicio');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  expect(screen.getByLabelText(DOES)).toHaveValue('Da una luz');
  await follow('Inicio');
  await screen.findByRole('heading', { name: 'Tu negocio' });
  expect(server.campaigns).toEqual([]);
});

test('the three ads only have what the person said', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads');
  await title('Tres formas de contarlo');
  expect((await card('El problema')).text()).toContain('A los niños les cuesta dormir con la luz apagada. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.');
  expect((await card('Verlo en acción')).text()).toContain('Con un toque pasa de blanco a naranja. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.');
  expect((await card('Verlo en acción')).text()).toContain('Lámpara de luna por $ 99.900Enviar mensaje');
  expect((await card('La confianza')).text()).toContain('Pagas cuando te llega, en 3 a 5 días. Trae la lámpara');
  expect((await card('El problema')).getByText('Aquí va tu foto o tu video')).toBeVisible();
});

test('an ad can be left out, and never all of them', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads');
  await press('No usar este: El problema');
  expect((await card('El problema')).text()).toContain('No lo usas');
  await press('No usar este: La confianza');
  expect((await card('Verlo en acción')).text()).toContain('Es el único que usas.');
  expect(screen.queryByRole('button', { name: /^No usar este/ })).not.toBeInTheDocument();
  await press('Usar este: El problema');
  await waitFor(() => { expect(server.campaigns[0]?.ads.map(({ number, used }) => [number, used])).toEqual([[1, true], [3, false]]); });
});

test('after changing an answer, the ads of the app change and the ones of the person stay, with the new version at hand', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads');
  await follow('Cambiarlo: El problema');
  await type('Lo que dice', 'Una luz para dormir mejor.');
  await press('Guardar');
  await title('Tres formas de contarlo');
  expect(server.campaigns[0]?.ads).toMatchObject([{ number: 1, text: 'Una luz para dormir mejor.', written_by: 'person', angle: 'problem' }]);
  expect((await card('El problema')).queryByText(/sigue igual/)).not.toBeInTheDocument();

  await follow('Volver');
  await type(DOES, 'Alumbra la noche');
  await press('Ver los tres anuncios');
  expect((await card('Verlo en acción')).text()).toContain('Alumbra la noche.');
  const mine = await card('El problema');
  expect(mine.text()).toContain('Una luz para dormir mejor.');
  expect(mine.text()).toContain('Este lo escribiste tú, así que sigue igual.');
  await press('Dejar el mío: El problema');
  await waitFor(() => { expect(screen.queryByText(/sigue igual/)).not.toBeInTheDocument(); });

  await follow('Volver');
  await type(DOES, 'Da luz');
  await press('Ver los tres anuncios');
  await press('Usar el texto nuevo: El problema');
  await waitFor(() => { expect(screen.queryByText(/sigue igual/)).not.toBeInTheDocument(); });
  expect((await card('El problema')).text()).toContain('Da luz.');
  expect(server.campaigns[0]?.ads).toMatchObject([{ written_by: 'app' }]);
});

test('an ad with something to look at again says it while it is written, once, and is saved all the same', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads/1');
  await title('El problema');
  expect(screen.queryByRole('heading', { name: /^Revisa/ })).not.toBeInTheDocument();
  const told = screen.getByRole('status');
  expect(told).toBeEmptyDOMElement();
  await type('Lo que dice', 'Cura el insomnio, solo hoy.');
  const found = await card('Revisa 2 cosas antes de publicarlo');
  expect(told).toHaveTextContent('Revisa 2 cosas antes de publicarlo');
  expect(found.getByRole('heading', { name: '«Cura el insomnio»' })).toBeVisible();
  expect(found.getByRole('heading', { name: '«solo hoy»' })).toBeVisible();
  expect(found.text()).toContain('La decisión final sobre un anuncio es de Meta o de TikTok.');
  await press('Guardar');
  await title('Tres formas de contarlo');
  expect(server.campaigns[0]?.ads).toMatchObject([{ text: 'Cura el insomnio, solo hoy.' }]);
  expect((await card('El problema')).text()).toContain('2 cosas por revisar');

  await follow('Cambiarlo: El problema');
  await press('Volver a lo que propuso la app');
  expect(screen.getByLabelText('Lo que dice')).toHaveValue('A los niños les cuesta dormir con la luz apagada. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.');
  await press('Guardar');
  await title('Tres formas de contarlo');
  expect(server.campaigns[0]?.ads).toMatchObject([{ written_by: 'app' }]);
});

test('the editor shows how much is read before «ver más»', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads/1');
  await type('Lo que dice', `${'Da luz. '.repeat(15)}Y también acompaña toda la noche.`);
  expect(screen.getByText(/^153 letras\. Se leen unas 125 antes/)).toBeVisible();
  expect(screen.getByText('ver más').closest('p')).toHaveTextContent(/Da luz\. Y… ver más$/);
});

test('an empty ad is not saved', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads/2');
  await type('Lo que dice', '');
  await press('Guardar');
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe lo que dice el anuncio.');
  await type('Lo que dice', 'Una lámpara');
  await type('El título', '');
  await press('Guardar');
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe el título.');
  expect(server.campaigns[0]?.ads).toEqual([]);
});

test('the video has its scenes, and they can be copied', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow({ problem: '' })];
  // It puts a clipboard in the page, which has none here.
  userEvent.setup();
  open('/radar/p-lamp/ads/2');
  const video = await card('Tu video, en 20 segundos');
  expect(video.text()).toContain('0 a 3 s1. Lo que llama la atención');
  expect(video.text()).toContain('Di: Con un toque pasa de blanco a naranja.');
  // The person didn't say what goes there, so nothing is made up.
  expect(video.text()).toContain('3. En la casaMuestra: El lugar donde se usa, sin mostrar caras.16 a 20 s4. Cierre');
  await press('Copiar las escenas');
  expect(await video.findByText('Copiado.')).toBeVisible();
  const copied = await navigator.clipboard.readText();
  expect(copied).toContain('1. Lo que llama la atención (0 a 3 s)');
  expect(copied).toContain('Di: Pagas cuando te llega.');
});

test('how much and when to stop come from the numbers of the product', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads');
  await press('Seguir');
  await title('Cuánto gastar y cuándo parar');
  expect(screen.getByLabelText('¿Cuánto puedes perder, como máximo?')).toHaveValue('210.000');
  expect(screen.getByLabelText('¿Cuánto gastarás al día?')).toHaveValue('35.000');
  const rules = await card('Párala antes si pasa esto');
  expect(rules.text()).toContain('$ 25.936');
  expect(rules.text()).toContain('Llevas $ 77.808 y menos de tres pedidos');
  expect(rules.text()).toContain('Un anuncio lleva $ 51.872 y menos de dos pedidos');
  expect(rules.text()).toContain('Llegaste a $ 210.000');
  await type('¿Cuánto puedes perder, como máximo?', '100.000');
  await type('¿Cuánto gastarás al día?', '150.000');
  expect(rules.text()).toContain('Llegaste a $ 100.000');
  await press('Seguir');
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe $ 100.000 o menos: es tu límite.');
  await type('¿Cuánto gastarás al día?', '50.000');
  await follow('Volver');
  await title('Tres formas de contarlo');
  expect(server.campaigns).toMatchObject([{ loss_limit: 100_000, daily: 50_000 }]);
});

test('a limit that would come first takes the place of the other rules, and it says how few orders it pays for', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow({ loss_limit: 20_000, daily: 5_000 })];
  open('/radar/p-lamp/ads?step=3');
  const rules = await card('Párala antes si pasa esto');
  expect(rules.text()).toContain('Llegaste a $ 20.000');
  expect(rules.text()).not.toContain('menos de tres pedidos');
  expect(rules.text()).not.toContain('menos de dos pedidos');
  expect(rules.text()).toContain('Si cada pedido te cuesta eso, tu límite no paga ni uno. Puede que termines sin saber si falló el producto o si faltó dinero.');
  await type('¿Cuánto puedes perder, como máximo?', '60.000');
  expect(rules.text()).toContain('Si cada pedido te cuesta eso, tu límite paga 2. Con menos de 3 es difícil saber si fue el producto o la suerte.');
  expect(rules.text()).toContain('Un anuncio lleva $ 51.872 y menos de dos pedidos');
  await type('¿Cuánto puedes perder, como máximo?', '80.000');
  expect(rules.text()).not.toContain('tu límite paga');
});

test('with one ad there is nothing to turn off alone, and with no costs yet the app asks for them', async () => {
  const server = withLamp({ cost: null });
  server.campaigns = [campaignRow()];
  open('/radar/p-lamp/ads?step=3');
  const rules = await card('Párala antes si pasa esto');
  expect(rules.text()).toContain('Sin las cuentas de este producto no sabemos cuánto te puede costar cada pedido.');
  expect(rules.getByRole('link', { name: 'Hacer las cuentas' })).toHaveAttribute('href', '/radar/p-lamp/check?open=numbers');
  expect(rules.text()).not.toContain('menos de tres pedidos');
  expect(rules.text()).toContain('Llegaste a $ 210.000');
});

test('a step that needs what was not said yet opens the first one, and so does an ad', async () => {
  withLamp();
  const router = open('/radar/p-lamp/ads?step=3');
  await title('Cuéntale a la app de tu producto');
  await router.navigate('/radar/p-lamp/ads/2');
  await title('Cuéntale a la app de tu producto');
});

test('a test that began has its own ads: the next one starts clean', async () => {
  const server = withLamp();
  server.campaigns = [campaignRow({ id: 'then' })];
  server.tests = [testRow({ id: 'then', product_id: LAMP.id, started_on: '2026-12-10', stopped_on: '2026-12-15' })];
  open('/radar/p-lamp/ads');
  await title('Cuéntale a la app de tu producto');
  await type(DOES, 'Da una luz');
  await follow('Inicio');
  await screen.findByRole('heading', { name: 'Tu negocio' });
  expect(server.campaigns).toHaveLength(2);
  expect(server.campaigns.find(({ id }) => id === 'then')).toMatchObject({ does: 'Da una luz suave para la noche y se carga con cable.' });
});
