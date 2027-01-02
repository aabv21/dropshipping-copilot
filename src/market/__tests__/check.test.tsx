import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, fakeServer, seenRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ROLLER = { id: 'p-roller', name: 'Rodillo quitapelos' };
const DAY = '2026-12-23';

/** Someone with a product to check, and whatever they had seen of it. */
function checking(seen: Parameters<typeof seenRow>[0][] = [], check: Parameters<typeof checkRow>[0] = {}) {
  const server = fakeServer(profile);
  server.products = [ROLLER];
  server.checks = [checkRow({ product_id: ROLLER.id, name_there: 'Pet hair roller', ...check })];
  server.seen = seen.map((row) => seenRow({ product_id: ROLLER.id, day: DAY, ...row }));
  return server;
}
const RISING = { source: 'trends_origin', country: 'US', trend: 'up' } as const;
const QUIET_HERE = { source: 'trends_here', country: 'CO', trend: 'none' } as const;
const BEST = { source: 'amazon', country: 'US', rank: 'best' } as const;
const NO_VIDEOS = { source: 'tiktok', country: 'US', found: false } as const;
const OFFERS = { source: 'offers_here', country: 'CO', offers: 22, low: 79_900, high: 139_900 } as const;
const ADS = { source: 'ads_here', country: 'CO', ads: 5 } as const;
const ALL = [RISING, QUIET_HERE, BEST, NO_VIDEOS, OFFERS, ADS];
const ANSWERS = { q_video: 'yes', q_home: 'yes', q_price: 'unknown', q_big: 'no', q_parts: 'yes', q_permit: 'no', q_brand: 'no' } as const;

const pick = async (question: string | RegExp, answer: string) => { await userEvent.click(within(await screen.findByRole('group', { name: question })).getByRole('radio', { name: answer })); };
const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const answer = async () => (await card('¿Vale la pena probarlo?')).text();

test('a name is enough to start: the product is added and its check opens', async () => {
  const server = fakeServer(profile);
  const router = open('/radar');
  await userEvent.type(await screen.findByLabelText('Nombre del producto'), '  Rodillo quitapelos ');
  await press('Empezar la revisión');
  expect(await screen.findByText('Escribe cómo se llama en inglés.')).toBeVisible();
  expect(screen.getByRole('link', { name: /Traducirlo/ })).toHaveAttribute('href', expect.stringContaining('text=Rodillo%20quitapelos'));
  await userEvent.type(screen.getByLabelText('Cómo se llama en inglés'), 'Pet hair roller');
  await press('Empezar la revisión');
  expect(await screen.findByText('Elige qué tipo de producto es.')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Tipo de producto'), 'Mascotas');
  await press('Empezar la revisión');

  expect(await screen.findByRole('heading', { level: 1, name: 'Rodillo quitapelos' })).toBeVisible();
  const [product] = server.products;
  expect(product).toMatchObject({ name: 'Rodillo quitapelos' });
  expect(router.state.location.pathname).toBe(`/radar/${product?.id ?? ''}`);
  expect(server.checks).toMatchObject([{ product_id: product?.id, name_there: 'Pet hair roller', niche: 'pets', origin: 'US' }]);
  expect(await answer()).toContain('Faltan datos');
  expect(await answer()).toContain('Son 5 pasos cortos');
});

test('where they speak Spanish, no other name is asked for', async () => {
  const server = fakeServer(profile);
  open('/radar');
  await userEvent.type(await screen.findByLabelText('Nombre del producto'), 'Rodillo quitapelos');
  await userEvent.selectOptions(screen.getByLabelText('Comparar con'), 'México');
  await userEvent.selectOptions(screen.getByLabelText('Tipo de producto'), 'Mascotas');
  expect(screen.queryByLabelText(/Cómo se llama en/)).not.toBeInTheDocument();
  await press('Empezar la revisión');
  await screen.findByRole('heading', { level: 1, name: 'Rodillo quitapelos' });
  expect(server.checks).toMatchObject([{ name_there: null, origin: 'MX' }]);
});

test('a product already sold is checked as the same one', async () => {
  const server = fakeServer(profile);
  server.products = [ROLLER];
  open('/radar');
  await userEvent.type(await screen.findByLabelText('Nombre del producto'), 'rodillo QUITAPELOS');
  await userEvent.selectOptions(screen.getByLabelText('Comparar con'), 'México');
  await userEvent.selectOptions(screen.getByLabelText('Tipo de producto'), 'Mascotas');
  await press('Empezar la revisión');
  await screen.findByRole('heading', { level: 1, name: ROLLER.name });
  expect(server.products).toEqual([ROLLER]);
  expect(server.checks).toMatchObject([{ product_id: ROLLER.id }]);
});

test('the whole check, from the first page to the answer', async () => {
  const server = checking();
  open('/radar/p-roller');
  expect(await screen.findByRole('link', { name: 'Google Trends, Estados Unidos' })).toHaveAttribute('href', expect.stringContaining('geo=US&q=Pet%20hair%20roller'));
  const here = screen.getByRole('link', { name: 'Google Trends, tu país' });
  expect(here).toHaveAttribute('target', '_blank');
  expect(here).toHaveAttribute('rel', 'noreferrer');

  await press('Guardar y seguir');
  expect(await screen.findByText('Responde las dos preguntas, o salta este paso.')).toBeVisible();
  await pick('¿Cómo va el interés en Estados Unidos?', 'Sube');
  await pick('¿Y en tu país?', 'Casi nadie busca');
  await press('Guardar y seguir');
  expect(await screen.findByText('El interés sube en Estados Unidos, y casi nadie lo busca en tu país.')).toBeVisible();
  expect(server.seen).toMatchObject([{ source: 'trends_origin', country: 'US', day: DAY, trend: 'up' }, { source: 'trends_here', country: 'CO', day: DAY, trend: 'none' }]);
  expect(await answer()).toContain('Llevas 1 de 5 pasos');

  await pick('¿Sale en Amazon?', 'Entre lo más vendido');
  await pick('¿Salen videos que lo venden en TikTok?', 'No');
  await press('Guardar y seguir');

  await userEvent.type(await screen.findByLabelText('Cuántas ofertas salen'), '22');
  await userEvent.type(screen.getByLabelText('El precio más bajo'), '139.900');
  await userEvent.type(screen.getByLabelText('El precio más alto'), '79.900');
  await press('Guardar y seguir');
  expect(await screen.findByText('El más bajo no puede pasar del más alto.')).toBeVisible();
  await userEvent.clear(screen.getByLabelText('El precio más bajo'));
  await userEvent.type(screen.getByLabelText('El precio más bajo'), '79.900');
  await userEvent.clear(screen.getByLabelText('El precio más alto'));
  await userEvent.type(screen.getByLabelText('El precio más alto'), '139.900');
  await press('Guardar y seguir');

  await userEvent.type(await screen.findByLabelText('Cuántos anuncios activos salen'), '5');
  await press('Guardar y seguir');

  await pick('¿Se entiende en un video corto?', 'Sí');
  await pick('¿Sirve para el clima y las casas de aquí?', 'Sí');
  await pick(/^¿Crees que aquí pagarían más de \$\s79\.900\?$/, 'No sé');
  await pick('¿Es grande, pesado o frágil?', 'No');
  await pick('¿Lleva batería o viene en tallas?', 'Sí');
  await pick('¿Es de salud, belleza, comida o para niños?', 'No');
  await press('Ver la respuesta');
  expect(await screen.findByText('Falta responder: ¿Muestra una marca o un personaje conocido?')).toBeVisible();
  await pick('¿Muestra una marca o un personaje conocido?', 'Sí');
  expect(screen.getByText(/vender copias puede hacer que te cierren la tienda/)).toBeVisible();
  await press('Ver la respuesta');

  await waitFor(async () => { expect(await answer()).toContain('Promete'); });
  expect(await answer()).toContain('Datos fuertes');
  expect(await answer()).toContain('72 de 100');
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: '¿Vale la pena probarlo?' }));
  expect(server.checks).toMatchObject([{ ...ANSWERS, q_brand: 'yes' }]);
});

test('each thing seen says when and where, and can be looked at again', async () => {
  const server = checking(ALL, ANSWERS);
  open('/radar/p-roller');
  const seen = await card('Lo que viste');
  expect(seen.text()).toContain('22 ofertas, entre $ 79.900 y $ 139.900.');
  expect(seen.text()).toContain('5 anuncios activos en tu país.');
  expect(seen.getAllByText('Visto por ti el 23 dic')).toHaveLength(4);
  expect(seen.getByRole('link', { name: 'Mercado Libre' })).toHaveAttribute('href', 'https://listado.mercadolibre.com.co/rodillo-quitapelos');

  await userEvent.click(seen.getByRole('button', { name: 'Cambiar: Mercado Libre' }));
  const offers = await screen.findByLabelText('Cuántas ofertas salen');
  expect(offers).toHaveValue('22');
  await userEvent.clear(offers);
  await userEvent.type(offers, '900');
  await press('Guardar');
  await waitFor(async () => { expect(await answer()).toContain('Espera'); });
  expect(server.seen.filter(({ source }) => source === 'offers_here')).toMatchObject([{ offers: 900, low: 79_900, high: 139_900 }]);
  expect((await card('Por qué 61 de 100')).text()).toContain('Hay espacio en tu país6 de 25');
});

test('a week later it is another look, and the one before stays', async () => {
  const server = checking(ALL.map((row) => ({ ...row, day: '2026-12-16' })), ANSWERS);
  open('/radar/p-roller');
  await press('Cambiar: Anuncios en Facebook e Instagram');
  await userEvent.clear(await screen.findByLabelText('Cuántos anuncios activos salen'));
  await userEvent.type(screen.getByLabelText('Cuántos anuncios activos salen'), '8');
  await press('Guardar');
  await waitFor(() => { expect(server.seen.filter(({ source }) => source === 'ads_here')).toMatchObject([{ day: '2026-12-16', ads: 5 }, { day: DAY, ads: 8 }]); });
});

test('what was seen too long ago does not count, and says so', async () => {
  checking(ALL.map((row) => ({ ...row, day: '2026-12-05' })), ANSWERS);
  open('/radar/p-roller');
  expect(await answer()).toContain('Faltan datos');
  expect(await answer()).toContain('Lo que viste ya es viejo');
  expect(screen.getAllByText('Lo viste hace 18 días. Pasados 14 ya no cuenta para la respuesta.')).toHaveLength(4);
  await press('Mirar otra vez: Mercado Libre');
  // What was seen then is not what is seen now.
  expect(await screen.findByLabelText('Cuántas ofertas salen')).toHaveValue('');
});

test('the numbers typed are still there when what was seen is old', async () => {
  checking(ALL.map((row) => ({ ...row, day: '2026-12-05' })), { ...ANSWERS, price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 70 });
  open('/radar/p-roller?open=numbers');
  const panel = within(await screen.findByRole('dialog', { name: 'Las cuentas de este producto' }));
  expect(panel.getByLabelText('Cuánto te cuesta')).toHaveValue('27.000');
  expect(panel.getByLabelText('Enviarlo')).toHaveValue('14.600');
  expect(await answer()).toContain('Lo que viste ya es viejo');
});

test('a skipped page is not held against the product', async () => {
  checking([BEST, { ...NO_VIDEOS, found: true }, { ...OFFERS, offers: 5 }, { ...ADS, ads: 0 }], ANSWERS);
  open('/radar/p-roller');
  expect(await answer()).toContain('Faltan datos');
  expect(await answer()).toContain('Llevas 4 de 5 pasos.');
});

test('the points say what was looked at, not that the answer was good', async () => {
  checking([RISING, { ...QUIET_HERE, trend: 'up' }, BEST, { ...NO_VIDEOS, found: true }, { ...OFFERS, offers: 5 }, ADS], { ...ANSWERS, q_video: 'no', q_home: 'no', q_price: 'no' });
  open('/radar/p-roller');
  expect((await card('Por qué 73 de 100')).text()).toContain('Encaja aquí0 de 20Si se entiende en video, si sirve en las casas y si lo pagarían.');
});

test.each([
  ['no', '799.000', '79.900', 'the price was too high by mistake', true],
  ['yes', '79.900', '89.900', 'it costs more now', true],
  ['yes', '79.900', '69.900', 'whoever pays more pays less', false],
  ['no', '79.900', '89.900', 'whoever would not pay less will not pay more', false],
] as const)('someone who said "%s" about %s is asked again at %s: %s (%s)', async (said, before, now, _why, isAsked) => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS, { ...OFFERS, low: Number(before.replace('.', '')), high: 899_900 }, ADS], { ...ANSWERS, q_price: said });
  open('/radar/p-roller');
  await press('Cambiar: Mercado Libre');
  const low = await screen.findByLabelText('El precio más bajo');
  await userEvent.clear(low);
  await userEvent.type(low, now);
  await press('Guardar');
  await waitFor(() => { expect(server.seen.find(({ source }) => source === 'offers_here')).toMatchObject({ low: Number(now.replace('.', '')) }); });
  expect(server.checks[0]?.q_price).toBe(isAsked ? null : said);
  if (isAsked) expect(await screen.findByRole('group', { name: (name) => plain(name) === `¿Crees que aquí pagarían más de $ ${now}?` })).toBeVisible();
});

test('when nobody sells it, the next step is saying what it would be sold for', async () => {
  checking([RISING, { ...QUIET_HERE, trend: 'up' }, BEST, { ...NO_VIDEOS, found: true }, { ...OFFERS, offers: 0, low: null, high: null }, ADS], ANSWERS);
  open('/radar/p-roller');
  expect(await answer()).toContain('Nadie lo vende en tu país, así que no hay un precio para comparar. Di a cuánto lo venderías tú.');
  await userEvent.click(screen.getByRole('link', { name: 'Hacer las cuentas' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Las cuentas de este producto' }));
  for (const [label, text] of [['A cuánto lo vendes', '119.900'], ['Enviarlo', '14.600'], ['Si lo devuelven', '9.000'], ['Comisiones', '4.800']] as const) await userEvent.type(panel.getByLabelText(label), text);
  await press('Guardar las cuentas');
  await waitFor(async () => { expect(await answer()).toContain('Promete'); });
});

test('nobody selling it is an answer too, with no prices to type', async () => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS]);
  open('/radar/p-roller');
  await userEvent.type(await screen.findByLabelText('Cuántas ofertas salen'), '0');
  expect(screen.queryByLabelText('El precio más bajo')).not.toBeInTheDocument();
  await press('Guardar y seguir');
  await waitFor(() => { expect(server.seen.at(-1)).toMatchObject({ source: 'offers_here', offers: 0, low: null, high: null }); });
  expect(await screen.findByText('Nadie lo ofrece.')).toBeVisible();
});

test('a step can be skipped, and done later', async () => {
  checking();
  open('/radar/p-roller');
  await press('Saltar este paso');
  expect(await screen.findByRole('group', { name: '¿Sale en Amazon?' })).toBeVisible();
  await press('Hacer este paso: Google Trends');
  expect(await screen.findByRole('group', { name: '¿Y en tu país?' })).toBeVisible();
});

test('with no connection nothing typed is lost, and saving again leaves one', async () => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS, OFFERS]);
  open('/radar/p-roller');
  await userEvent.type(await screen.findByLabelText('Cuántos anuncios activos salen'), '5');
  server.loseAnswer = true;
  await press('Guardar y seguir');
  expect(await screen.findByText(/no sabemos si se guardó/)).toBeVisible();
  expect(screen.getByLabelText('Cuántos anuncios activos salen')).toHaveValue('5');
  await press('Guardar y seguir');
  expect(await screen.findByText('5 anuncios activos en tu país.')).toBeVisible();
  expect(server.seen.filter(({ source }) => source === 'ads_here')).toHaveLength(1);
});

test('offline it does not even try: it says so, and what was typed stays', async () => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS, OFFERS]);
  open('/radar/p-roller');
  await userEvent.type(await screen.findByLabelText('Cuántos anuncios activos salen'), '5');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const before = server.calls.length;
  await press('Guardar y seguir');
  expect(await screen.findByText(/^No se guardó porque no hay conexión/)).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'No me interesa' }));
  const dismiss = within(await screen.findByRole('dialog'));
  await userEvent.click(dismiss.getAllByRole('radio')[0] as HTMLElement);
  await userEvent.click(dismiss.getByRole('button', { name: 'Pasarlo a Descartados' }));
  expect(await dismiss.findByText(/^No se guardó porque no hay conexión/)).toBeVisible();
  expect(server.calls.slice(before).filter(({ method }) => method !== 'GET')).toEqual([]);
  online.mockRestore();
  await userEvent.click(dismiss.getByRole('button', { name: 'Cerrar' }));
  expect(screen.getByLabelText('Cuántos anuncios activos salen')).toHaveValue('5');
});

test('counts and prices that make no sense are not saved', async () => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS]);
  open('/radar/p-roller');
  await press('Guardar y seguir');
  expect(await screen.findByText('Escribe un número entero. Si no sale nada, escribe 0.')).toBeVisible();
  await userEvent.type(screen.getByLabelText('Cuántas ofertas salen'), '1.240');
  await userEvent.type(screen.getByLabelText('El precio más bajo'), '79.9');
  await userEvent.type(screen.getByLabelText('El precio más alto'), '139.900');
  await press('Guardar y seguir');
  expect(plain((await screen.findByText(/No sabemos si son/)).textContent)).toContain('$ 79.900');
  expect(server.seen).toHaveLength(4);
});

test.each([['~57 resultados', 57], ['~1.240 results', 1_240], ['≈ 12', 12], ['+ 10.000 resultados', 10_000], ['1 resultado', 1]])('"%s" is a count copied as the page writes it', async (typed, ads) => {
  const server = checking([RISING, QUIET_HERE, BEST, NO_VIDEOS, OFFERS]);
  open('/radar/p-roller');
  await userEvent.type(await screen.findByLabelText('Cuántos anuncios activos salen'), typed);
  await press('Guardar y seguir');
  await waitFor(() => { expect(server.seen.at(-1)).toMatchObject({ source: 'ads_here', ads }); });
});

test('a kind the person never wants to sell is discarded, whatever the numbers say', async () => {
  const server = checking(ALL, { ...ANSWERS, niche: 'health' });
  server.profile.niches_never = ['health'];
  open('/radar/p-roller');
  await waitFor(async () => { expect(await answer()).toContain('Descártalo'); });
  expect(await answer()).toContain('Es de Salud, y dijiste que nunca lo quieres vender.');
});

test('a doubt about the permit waits', async () => {
  checking(ALL, { ...ANSWERS, q_permit: 'unknown' });
  open('/radar/p-roller');
  expect(await answer()).toContain('Espera');
  expect(await answer()).toContain('puede necesitar un permiso');
});

test('the name can be fixed, and the searches follow', async () => {
  const server = checking();
  open('/radar/p-roller');
  await userEvent.click(await screen.findByRole('link', { name: 'Cambiar los datos' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Datos del producto' }));
  await userEvent.clear(panel.getByLabelText('Nombre del producto'));
  await userEvent.type(panel.getByLabelText('Nombre del producto'), 'Rodillo para pelos');
  await userEvent.selectOptions(panel.getByLabelText('Comparar con'), 'México');
  await userEvent.click(panel.getByRole('button', { name: 'Guardar cambios' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Rodillo para pelos' })).toBeVisible();
  expect(server.products).toEqual([{ id: 'p-roller', name: 'Rodillo para pelos' }]);
  expect(await screen.findByRole('link', { name: 'Google Trends, México' })).toHaveAttribute('href', expect.stringContaining('geo=MX&q=Rodillo%20para%20pelos'));
});

test('what was seen in one country does not count for another', async () => {
  checking(ALL, { ...ANSWERS, origin: 'MX' });
  open('/radar/p-roller');
  expect(await answer()).toContain('Faltan datos');
  expect(await answer()).toContain('Llevas 3 de 5 pasos');
});

test('a product that is not there says so', async () => {
  checking();
  open('/radar/other');
  expect(await screen.findByText('Este producto no está en tu radar.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Volver al radar' })).toHaveAttribute('href', '/radar');
});

test('in English, a country is said the way it is in a sentence', async () => {
  checking(ALL, ANSWERS);
  localStorage.setItem('locale', 'en');
  open('/radar/p-roller');
  expect(await screen.findByText('Interest is rising in the United States, and almost nobody searches for it in your country.')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Google Trends, United States' })).toBeVisible();
});
