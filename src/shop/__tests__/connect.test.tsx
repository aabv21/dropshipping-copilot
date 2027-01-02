import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { get } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { fakeServer, shopRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const KEY = 'a-made-up-key-0001';
const URL_OF = `${String(import.meta.env['VITE_SUPABASE_URL'])}/functions/v1/shopify/${shopRow().address}`;
const TOLD = '2026-12-23T15:20:00Z';
const follow = async (name: string) => userEvent.click(await screen.findByRole('link', { name }));
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const title = () => screen.findByRole('heading', { level: 1 });
const asked = (server: ReturnType<typeof fakeServer>, path: string) => server.calls.filter((call) => call.path === path);
/** The state of each of the two notices. */
const told = async (name: string) => plain((await screen.findByText(name, { selector: 'strong' })).closest('li')?.textContent);
const say = () => plain(screen.getByRole('status').textContent);
/** Three seconds later, without waiting for them. */
const later = () => act(() => vi.advanceTimersByTimeAsync(3_000));
const withTimers = () => { vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 23, 10) }); };

test('with Premium, the two ways are there, and what is kept of an order is said before starting', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  open('/more');
  await follow('Traer mis ventas');
  expect(await title()).toHaveTextContent('Tu tienda en Shopify');
  const alone = await card('Que las ventas lleguen solas');
  expect(alone.text()).toContain('La app no entra a tu tienda ni puede cambiarle nada');
  const takes = await card('Qué toma la app de cada pedido');
  expect(takes.getAllByRole('list').map((list) => within(list).getAllByRole('listitem').length)).toEqual([4, 4]);
  const file = await card('Traer el archivo');
  expect(file.getByRole('link', { name: 'Traer un archivo' })).toHaveAttribute('href', '/ledger/import');
  expect(file.getByRole('link', { name: 'Cómo bajarlo' })).toHaveAttribute('href', '/ledger/import?how=shop');
  // Looking doesn't make anything.
  expect(asked(server, '/rest/v1/rpc/open_shop')).toEqual([]);
});

test('without Premium the file goes first, and no address is made', async () => {
  const server = fakeServer(profile);
  open('/more/shop');
  const file = await card('Trae tus ventas con un archivo');
  expect(file.getByRole('link', { name: 'Traer un archivo' })).toHaveClass('primary');
  const alone = await card('Que las ventas lleguen solas');
  expect(alone.text()).toContain('Estamos construyendo Premium.');
  expect(alone.getByRole('link', { name: 'Ver qué trae Premium' })).toHaveAttribute('href', '/more/plan');
  expect(screen.queryByRole('button', { name: 'Conectar mi tienda' })).toBeNull();
  expect(asked(server, '/rest/v1/rpc/open_shop')).toEqual([]);
  // Nor by writing the address of the page.
  cleanup();
  const router = open('/more/shop/connect/1');
  await card('Trae tus ventas con un archivo');
  expect(router.state.location.pathname).toBe('/more/shop');
});

test('from the first step to the last, and what is copied is what is seen', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  const router = open('/more/shop');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Conectar mi tienda' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Dile a Shopify a dónde avisar' })).toBeVisible();
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '1');
  expect(screen.getByText(URL_OF)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Copiar la URL' }));
  expect(await navigator.clipboard.readText()).toBe(URL_OF);
  expect(screen.getByText('Creación del pedido')).toBeVisible();
  expect(screen.getByText('Actualización del pedido')).toBeVisible();

  await user.click(screen.getByRole('link', { name: 'Ya creé los dos' }));
  // Each step is a page, and a new page is read from its start.
  expect(await screen.findByRole('heading', { level: 1, name: 'Pega la clave de tu tienda' })).toBeVisible();
  expect(screen.getByRole('main')).toHaveFocus();
  const field = screen.getByRole('textbox', { name: 'Clave' });
  await user.type(field, 'corta');
  await user.click(screen.getByRole('button', { name: 'Guardar la clave' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Esa clave no está completa');
  expect(field).toHaveFocus();
  await user.clear(field);
  await user.type(field, `  ${KEY} `);
  await user.click(screen.getByRole('button', { name: 'Guardar la clave' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Haz la prueba' })).toBeVisible();
  expect(server.shopKey).toBe(KEY);
  expect(router.state.location.pathname).toBe('/more/shop/connect/3');
});

test('coming back goes on where it was left, with the same address', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  const router = open('/more/shop');
  await press('Conectar mi tienda');
  await screen.findByText(URL_OF);
  await follow('Seguir después');
  const left = await card('Termina de conectar tu tienda');
  expect(left.text()).toContain('Vas en el paso 1 de 3');
  await userEvent.click(left.getByRole('link', { name: 'Seguir' }));
  await follow('Ya creé los dos');
  await screen.findByRole('textbox', { name: 'Clave' });
  cleanup();

  open('/more/shop');
  expect((await card('Termina de conectar tu tienda')).text()).toContain('Vas en el paso 2 de 3');
  await follow('Seguir');
  await follow('Volver al paso 1');
  expect(await screen.findByText(URL_OF)).toBeVisible();
  expect(asked(server, '/rest/v1/rpc/open_shop')).toHaveLength(1);
  // The last step needs the key.
  cleanup();
  open('/more/shop/connect/3');
  expect(await screen.findByRole('textbox', { name: 'Clave' })).toBeVisible();
  expect(router.state.location.pathname).toBe('/more/shop/connect/2');
});

test('the key stays nowhere but in the database', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow();
  open('/more/shop/connect/2');
  const field = await screen.findByRole('textbox', { name: 'Clave' });
  // A field for a password would be offered to be remembered, and one with a name would come back in other forms.
  expect(field).toHaveAttribute('autocomplete', 'off');
  expect(field).toHaveAttribute('type', 'text');
  expect(field).not.toHaveAttribute('name');
  await userEvent.type(field, KEY);
  await press('Guardar la clave');
  await screen.findByRole('heading', { level: 1, name: 'Haz la prueba' });
  // The copy on the device is written at most once a second.
  await waitFor(async () => { vi.setSystemTime(Date.now() + 1_000); expect(await get('cache:user-a')).toContain('"has_key":true'); }, { timeout: 4_000 });
  expect(await get('cache:user-a')).not.toContain(KEY);
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain(KEY);
  cleanup();
  open('/more/shop/connect/2');
  expect(await screen.findByRole('textbox', { name: 'Clave' })).toHaveValue('');
});

test('the test is watched only while something is missing, and each notice is said once', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true });
  withTimers();
  open('/more/shop/connect/3');
  expect(await told('Creación del pedido')).toContain('Esperando');
  expect(screen.getByText('Faltan los dos. Suelen tardar menos de un minuto.')).toBeVisible();
  expect(say()).toBe('');
  const reads = () => asked(server, '/rest/v1/shops').length;
  const before = reads();
  await later();
  expect(reads()).toBe(before + 1);
  expect(say()).toBe('');

  server.shop = shopRow({ has_key: true, created_told_at: TOLD });
  await later();
  expect(await told('Creación del pedido')).toContain('Llegó');
  expect(await told('Actualización del pedido')).toContain('Esperando');
  expect(say()).toBe('Llegó el de «Creación del pedido». Falta uno.');
  expect(screen.getByText('Falta uno. Suele tardar menos de un minuto.')).toBeVisible();

  server.shop = shopRow({ has_key: true, created_told_at: TOLD, updated_told_at: TOLD, domain: 'tu-tienda.myshopify.com' });
  await later();
  expect(await screen.findByText('Conectada')).toHaveFocus();
  expect(await title()).toHaveTextContent('Tu tienda en Shopify');
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('row', { name: 'Tienda tu-tienda.myshopify.com' })).toBeVisible();
  const older = await card('Faltan las ventas de antes');
  expect(older.getByRole('link', { name: 'Traer las de antes' })).toHaveAttribute('href', '/ledger/import?how=shop');
  expect(older.getByRole('link', { name: 'Empezar desde hoy' })).toHaveAttribute('href', '/more/shop');
  // There is nothing left to wait for.
  const after = reads();
  await later();
  await later();
  expect(reads()).toBe(after);
});

test('leaving the last step stops asking', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true });
  withTimers();
  open('/more/shop/connect/3');
  await told('Creación del pedido');
  await follow('Seguir después');
  await card('Termina de conectar tu tienda');
  const before = asked(server, '/rest/v1/shops').length;
  await later();
  await later();
  expect(asked(server, '/rest/v1/shops')).toHaveLength(before);
});

test('one that came with another key says so, and only the key is asked again', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true });
  server.shopKey = 'cut-short';
  withTimers();
  open('/more/shop/connect/3');
  await told('Creación del pedido');
  server.shop = { ...server.shop, refused_at: TOLD };
  await later();
  expect(await screen.findByRole('heading', { level: 1, name: 'Llegó, pero con otra clave' })).toBeVisible();
  expect(say()).toBe('Llegó un aviso, pero con otra clave.');
  await userEvent.type(screen.getByRole('textbox', { name: 'Clave' }), KEY);
  await press('Guardar la clave');
  expect(await screen.findByRole('heading', { level: 1, name: 'Haz la prueba' })).toHaveFocus();
  expect(server.shopKey).toBe(KEY);
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('when nothing comes, it says what to look at', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true });
  open('/more/shop/connect/3');
  await follow('No me llega');
  const panel = await screen.findByRole('dialog', { name: 'Si no te llega' });
  expect(within(panel).getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(['La URL', 'El formato', 'El evento']);
  expect(within(panel).getByRole('button', { name: 'Copiarla otra vez' })).toBeVisible();
});

test('closing asks first, says what stays, and only then forgets it', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow({ has_key: true, created_told_at: TOLD, updated_told_at: TOLD, domain: 'tu-tienda.myshopify.com' });
  open('/more/shop');
  await follow('Desconectar');
  const panel = await screen.findByRole('dialog', { name: '¿Desconectar tu tienda?' });
  expect(within(panel).getByText('Las que ya están en tus cuentas se quedan.')).toBeVisible();
  expect(within(panel).getByText(/Los dos avisos los borras tú en Shopify/)).toBeVisible();
  await userEvent.click(within(panel).getByRole('button', { name: 'Dejarla conectada' }));
  expect(server.shop).not.toBeNull();
  await follow('Desconectar');
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desconectar' }));
  expect(await screen.findByRole('button', { name: 'Conectar mi tienda' })).toBeVisible();
  expect(server.shop).toBeNull();
});

test('a shop whose Premium ended says that its sales do not come by themselves', async () => {
  const server = fakeServer(profile);
  server.shop = shopRow({ has_key: true, created_told_at: TOLD, updated_told_at: TOLD });
  open('/more/shop');
  await card('Trae tus ventas con un archivo');
  const alone = await card('Que las ventas lleguen solas');
  expect(alone.text()).toContain('Tu tienda sigue conectada, pero sin Premium sus ventas no entran solas.');
  expect(alone.getByRole('link', { name: 'Desconectar' })).toBeVisible();
});

test('with no connection nothing is promised', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.shop = shopRow();
  open('/more/shop/connect/2');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Clave' }), KEY);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await press('Guardar la clave');
  expect(await screen.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  expect(server.shopKey).toBeNull();
  expect(screen.getByRole('textbox', { name: 'Clave' })).toHaveValue(KEY);
});
