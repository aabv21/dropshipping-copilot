import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { MetaReply } from '../../../supabase/functions/_shared/meta/attend.ts';
import { adRow, campaignRow, LAMP } from '../../test/lamp.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { fakeServer, metaAdRow, metaDayRow, metaRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const follow = async (name: string | RegExp) => userEvent.click(await screen.findByRole('link', { name }));
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const sent = (server: ReturnType<typeof fakeServer>, name: string) => server.calls.filter(({ path }) => path === `/rest/v1/rpc/${name}`).map(({ body }) => body);

/** A connected account with an ad of the lamp and another one that nobody has said what it is. */
function connected(row: Parameters<typeof metaRow>[0] = {}) {
  const server = fakeServer(profile);
  server.premium = true;
  server.products = [LAMP];
  server.meta = metaRow(row);
  server.metaAds = [metaAdRow({ meta_ad: '1', name: 'Lámpara de luna, anuncio 1', place: 'product', product_id: 'p-lamp', ad_number: 1 }), metaAdRow({ meta_ad: '2' })];
  server.metaDays = [metaDayRow({ meta_ad: '1', chats: 3 }), metaDayRow({ meta_ad: '1', day: '2026-12-22', amount_minor: 30_000, chats: 5 }), metaDayRow({ meta_ad: '2', day: '2026-12-20', amount_minor: 45_000, clicks: 1 })];
  return server;
}

test('what was spent today, when it was read, and what each ad took', async () => {
  connected();
  open('/more/meta');
  const today = await card('Hoy, según Meta');
  expect(today.text()).toContain('$ 12.000');
  expect(today.text()).toContain('Leído hoy, 10:20');
  expect(today.text()).toContain('Lo de cada producto ya cuenta para el límite de su prueba. Entra a tus cuentas cuando el día termina.');
  expect(today.text()).not.toContain('no cuentan');
  const ads = await card('Tus anuncios');
  expect(ads.text()).toContain('Desde el 1 de diciembre');
  const [lamp] = ads.getAllByRole('listitem').map(({ textContent }) => plain(textContent));
  expect(lamp).toContain('Lámpara de luna, anuncio 1');
  expect(lamp).toContain('$ 42.000');
  expect(lamp).toContain('8 conversaciones');
  // The one that nobody has said what it is waits in its own place.
  expect(ads.getAllByRole('listitem')).toHaveLength(1);
});

test('the numbers are brought when asked, and why not if they are not', async () => {
  const server = connected();
  let reply: MetaReply = { kind: 'no', why: 'wait' };
  server.askMeta = () => reply;
  open('/more/meta');
  await press('Traer ahora');
  expect(await screen.findByText(/Se leyó hace poco/)).toHaveAttribute('role', 'status');
  reply = { kind: 'read' };
  server.metaDays.push(metaDayRow({ meta_ad: '1', day: '2026-12-23', amount_minor: 5_000 }));
  await press('Traer ahora');
  expect(await screen.findByText('Listo: es lo último que tiene Meta.')).toHaveAttribute('role', 'status');
  expect((await card('Hoy, según Meta')).text()).toContain('$ 17.000');
});

test('a figure of another day is not said to be of today', async () => {
  connected({ read_at: '2026-12-22T15:20:00Z' });
  open('/more/meta');
  const today = await card('Hoy, según Meta');
  expect(today.text()).toContain('Aún no se sabe');
  expect(today.text()).toContain('Leído el 22 de diciembre, 10:20');
  expect(today.text()).not.toContain('$');
});

test('an ad in dollars with no rate stays in dollars', async () => {
  const server = connected({ currency: 'USD', timezone: 'America/New_York' });
  server.metaDays = [metaDayRow({ meta_ad: '1', amount_minor: 350, currency: 'USD', main_minor: null })];
  open('/more/meta');
  expect((await card('Hoy, según Meta')).text()).toMatch(/3,50/);
  // Its days begin at another hour, and that is said.
  expect((await card('Tu cuenta')).text()).toContain('Los días son los de America/New_York');
});

test('an ad that nobody has said what it is waits, and saying it puts it in its place', async () => {
  const server = connected();
  server.campaigns = [campaignRow({ ads: [adRow(), adRow({ number: 2, angle: 'seen' })] })];
  open('/more/meta');
  const waits = await card('1 anuncio no dice de qué producto es');
  expect(waits.text()).toContain('Promo de diciembre');
  expect(waits.text()).toContain('$ 45.000');
  expect(waits.text()).toContain('no está en tus cuentas');
  await follow('Decir de qué es: Promo de diciembre');
  const panel = within(await screen.findByRole('dialog', { name: '¿De qué es este anuncio?' }));
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Elige una de las tres.');
  await userEvent.click(panel.getByRole('radio', { name: 'De un producto' }));
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Elige el producto.');
  await userEvent.selectOptions(panel.getByRole('combobox', { name: 'Producto' }), 'Lámpara de luna');
  // It may be one of those that the app wrote.
  await userEvent.click(panel.getByRole('radio', { name: /^2\./ }));
  await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
  await vi.waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
  expect(sent(server, 'place_meta_ads')).toEqual([{ p_ads: ['2'], p_place: 'product', p_product: 'p-lamp', p_number: 2 }]);
  expect(screen.queryByText(/no dice de qué producto es/)).toBeNull();
  expect((await card('Tus anuncios')).getAllByRole('listitem')).toHaveLength(2);
});

test('it can be of the business and of no product, or not count at all, and be changed later', async () => {
  const server = connected();
  open('/more/meta');
  await follow('Decir de qué es: Promo de diciembre');
  await userEvent.click(await screen.findByRole('radio', { name: 'De mi negocio, de ningún producto en particular' }));
  await press('Guardar');
  await vi.waitFor(() => { expect(sent(server, 'place_meta_ads')).toEqual([{ p_ads: ['2'], p_place: 'none' }]); });
  await follow('Cambiar: Promo de diciembre');
  expect(await screen.findByRole('radio', { name: 'De mi negocio, de ningún producto en particular' })).toBeChecked();
  await userEvent.click(screen.getByRole('radio', { name: 'No es de este negocio' }));
  await press('Guardar');
  await vi.waitFor(() => { expect(sent(server, 'place_meta_ads').at(-1)).toEqual({ p_ads: ['2'], p_place: 'out' }); });
  expect((await card('Tus anuncios')).text()).toContain('No se cuenta');
});

test('what an ad that waits took today is said not to count yet', async () => {
  const server = connected();
  server.metaDays.push(metaDayRow({ meta_ad: '2', amount_minor: 7_000 }));
  open('/more/meta');
  const today = await card('Hoy, según Meta');
  expect(today.text()).toContain('$ 19.000');
  expect(today.text()).toContain('De eso, $ 7.000 no cuentan todavía: falta decir de qué son.');
});

test('an ad that waits is asked about however long ago it spent', async () => {
  const server = connected({ since: '2026-06-01' });
  server.metaDays = [metaDayRow({ meta_ad: '1', day: '2026-07-01' }), metaDayRow({ meta_ad: '2', day: '2026-07-01', amount_minor: 45_000 })];
  open('/more/meta');
  expect((await card('1 anuncio no dice de qué producto es')).text()).toContain('$ 45.000');
  // The others are shown only for the last days.
  expect(screen.queryByText('Lámpara de luna, anuncio 1')).toBeNull();
});

test('with every ad waiting, it is not said that there was no spending', async () => {
  const server = connected();
  server.metaAds = server.metaAds.slice(1);
  open('/more/meta');
  await card('1 anuncio no dice de qué producto es');
  expect(screen.queryByText(/no tiene gasto/)).toBeNull();
});

test('those that are left can be left out at once', async () => {
  const server = connected();
  server.metaAds.push(metaAdRow({ meta_ad: '3', name: 'Otra promo' }));
  server.metaDays.push(metaDayRow({ meta_ad: '3', amount_minor: 1_000 }));
  open('/more/meta');
  await card('2 anuncios no dicen de qué producto son');
  await press('No contar los que faltan');
  await vi.waitFor(() => { expect(sent(server, 'place_meta_ads')).toEqual([{ p_ads: ['2', '3'], p_place: 'out' }]); });
  await vi.waitFor(() => { expect(screen.queryByText(/no dicen de qué producto son/)).toBeNull(); });
});

test('days on which Meta says more are asked once for each product, with three answers', async () => {
  const server = connected();
  server.metaApart = [
    { product_id: 'p-lamp', day: '2026-12-20', meta_minor: 40_000, noted_minor: 25_000 }, { product_id: 'p-lamp', day: '2026-12-21', meta_minor: 42_000, noted_minor: 35_000 },
    { product_id: null, day: '2026-12-21', meta_minor: 9_000, noted_minor: 5_000 },
  ];
  open('/more/meta');
  const apart = await card('Meta dice más de lo que anotaste');
  expect(apart.text()).toContain('En tus cuentas se queda lo tuyo hasta que lo digas, y para el límite de una prueba cuenta lo de Meta.');
  expect(apart.text()).toContain('En 2 días anotaste $ 60.000, y Meta dice $ 82.000');
  expect(apart.text()).toContain('El 21 de diciembre anotaste $ 5.000, y Meta dice $ 9.000');
  await userEvent.click(apart.getByRole('button', { name: 'Dejar lo de Meta: Lámpara de luna' }));
  await vi.waitFor(() => { expect(sent(server, 'tell_meta_days')).toEqual([{ p_product: 'p-lamp', p_days: ['2026-12-20', '2026-12-21'], p_answer: 'meta' }]); });
  await vi.waitFor(() => { expect(screen.queryByRole('button', { name: 'Dejar lo de Meta: Lámpara de luna' })).toBeNull(); });
  // It is compared with that of several products.
  await press('Dejar lo mío: Lo que anotaste sin producto');
  await vi.waitFor(() => { expect(sent(server, 'tell_meta_days').at(-1)).toEqual({ p_product: null, p_days: ['2026-12-21'], p_answer: 'kept' }); });
  await vi.waitFor(() => { expect(screen.queryByText('Meta dice más de lo que anotaste')).toBeNull(); });
});

test('a key that stopped says since when nothing is known and what to do', async () => {
  connected({ trouble: 'key', trouble_at: '2026-12-22T20:00:00Z', read_at: '2026-12-22T15:20:00Z' });
  open('/more/meta');
  const stopped = await card('La clave dejó de servir');
  expect(stopped.text()).toContain('22 de diciembre');
  expect(stopped.getByRole('link', { name: 'Poner otra clave' })).toHaveAttribute('href', '/more/meta/connect/2');
  expect(stopped.getByRole('link', { name: 'Cómo hacerla' })).toHaveAttribute('href', '/more/meta/connect/1');
  expect(screen.queryByText('Conectada')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Traer ahora' })).toBeNull();
  // Nothing else comes in with that key.
  expect(screen.queryByText(/Entra a tus cuentas cuando/)).toBeNull();
});

test('an account that Meta stopped is said, and the numbers go on', async () => {
  connected({ trouble: 'account', trouble_at: '2026-12-23T15:20:00Z' });
  open('/more/meta');
  expect((await card('Meta detuvo tu cuenta publicitaria')).getByRole('link', { name: 'Abrir Meta' })).toHaveAttribute('href', 'https://adsmanager.facebook.com/');
  expect((await card('Hoy, según Meta')).text()).toContain('$ 12.000');
});

test.each([['2026-12-30', 'Tu clave se acaba el 30 de diciembre'], ['2026-12-23', 'Tu clave se acaba hoy'], ['2026-12-31', null]])('a key that ends on %s', async (day, words) => {
  connected({ key_ends_on: day });
  open('/more/meta');
  expect((await card('Tu cuenta')).text()).toContain('Se acaba el');
  if (words === null) expect(screen.queryByText(/Tu clave se acaba/)).toBeNull();
  else expect((await card(words)).getByRole('link', { name: 'Poner otra clave' })).toBeVisible();
});

test('closing asks first, says what stays, and only then forgets it', async () => {
  const server = connected();
  open('/more/meta');
  await follow('Desconectar');
  const panel = within(await screen.findByRole('dialog', { name: '¿Desconectar tus anuncios?' }));
  expect(panel.getByText('Lo que ya está en tus cuentas se queda.')).toBeVisible();
  await userEvent.click(panel.getByRole('button', { name: 'Dejarlos conectados' }));
  expect(server.meta).not.toBeNull();
  await follow('Desconectar');
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desconectar' }));
  expect(await screen.findByRole('link', { name: 'Conectar mis anuncios' })).toBeVisible();
  expect(server.meta).toBeNull();
});

test('someone whose Premium ended knows that it no longer reads, and can close it', async () => {
  const server = connected();
  server.premium = false;
  open('/more/meta');
  const alone = await card('Que el gasto llegue solo');
  expect(alone.text()).toContain('Tus anuncios siguen conectados, pero sin Premium la app no los lee.');
  expect(alone.getByRole('link', { name: 'Desconectar' })).toBeVisible();
});

test.each([['2026-12-21T09:00:00Z', true], ['2026-12-22T14:00:00Z', false]])('nothing read since %s', async (read_at, isQuiet) => {
  connected({ read_at });
  open('/more/meta');
  await card('Tu cuenta');
  expect(screen.queryByRole('heading', { name: 'Hace días que no se lee nada' }) !== null).toBe(isQuiet);
});
