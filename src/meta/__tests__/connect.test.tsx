import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { MetaAsk, MetaReply } from '../../../supabase/functions/_shared/meta/attend.ts';
import type { Account } from '../../../supabase/functions/_shared/meta/graph.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { fakeServer, metaRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const KEY = 'a-made-up-key-of-meta-0001';
const SHOP: Account = { id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', isWell: true };
const follow = async (name: string) => userEvent.click(await screen.findByRole('link', { name }));
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));
const title = (name: string) => screen.findByRole('heading', { level: 1, name });
const field = () => screen.findByRole('textbox', { name: 'Clave' });
const asked = (server: ReturnType<typeof fakeServer>) => server.calls.filter(({ path }) => path === '/functions/v1/meta').map(({ body }) => body as MetaAsk);
/** Someone with Premium, and what our server answers to each question. */
function withPremium(answer: (asked: MetaAsk) => MetaReply = () => ({ kind: 'accounts', accounts: [SHOP] })) {
  const server = fakeServer(profile);
  server.premium = true;
  server.askMeta = answer;
  return server;
}

test('with Premium, both ways are there, and what the app can do in Meta is said before starting', async () => {
  const server = withPremium();
  open('/more');
  await follow('Traer lo que gasto');
  expect(await title('Tus anuncios en Meta')).toBeVisible();
  expect((await card('Que el gasto llegue solo')).getByRole('link', { name: 'Conectar mis anuncios' })).toHaveAttribute('href', '/more/meta/connect/1');
  const can = await card('Qué puede hacer la app en tu Meta');
  expect(can.getAllByRole('list').map((list) => within(list).getAllByRole('listitem').length)).toEqual([3, 4]);
  expect(can.getByText('Gastar tu dinero')).toBeVisible();
  expect((await card('Traer el archivo')).getByRole('link', { name: 'Traer un archivo' })).toHaveAttribute('href', '/ledger/import?what=ads');
  expect(asked(server)).toEqual([]);
});

test('without Premium the file goes first, and the steps are not there', async () => {
  fakeServer(profile);
  open('/more/meta');
  const file = await card('Trae lo que gastaste con un archivo');
  expect(file.getByRole('link', { name: 'Traer un archivo' })).toHaveClass('primary');
  const alone = await card('Que el gasto llegue solo');
  expect(alone.text()).toContain('Estamos construyendo Premium.');
  expect(alone.getByRole('link', { name: 'Ver qué trae Premium' })).toHaveAttribute('href', '/more/plan');
  expect(screen.queryByRole('link', { name: 'Conectar mis anuncios' })).toBeNull();
  // Nor by writing the address of the page.
  cleanup();
  const router = open('/more/meta/connect/2');
  await card('Trae lo que gastaste con un archivo');
  expect(router.state.location.pathname).toBe('/more/meta');
});

test('from the first step to the last: the key, the account, and what it read', async () => {
  const server = withPremium(({ do: what }) => {
    if (what === 'account') server.meta = metaRow();
    else server.meta = metaRow({ account: null, account_name: null, currency: null, timezone: null, since: null, read_at: null });
    return what === 'account' ? { kind: 'read' } : { kind: 'accounts', accounts: [SHOP] };
  });
  const router = open('/more/meta');
  await follow('Conectar mis anuncios');
  await title('Haz una clave en Meta');
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '1');
  expect(within(screen.getByRole('main')).getByText(/marca solo «ads_read»/i)).toBeVisible();
  await follow('Ya tengo la clave');

  await title('Pega la clave');
  await userEvent.type(await field(), `  ${KEY} `);
  await press('Revisar y guardar');
  await title('¿De qué cuenta leemos?');
  // It came with the answer to the key, so nobody asks Meta again.
  expect(asked(server)).toEqual([{ do: 'key', key: KEY }]);
  // One alone is said too: it is whose money enters the accounts.
  expect(screen.getByRole('radio', { name: /Mi tienda/ })).toBeChecked();
  expect(screen.getByText('Cuenta 1111, en COP.')).toBeVisible();
  await press('Usar esta cuenta');
  await title('Tus anuncios en Meta');
  expect(await screen.findByText('Conectada')).toBeVisible();
  expect(asked(server).at(-1)).toEqual({ do: 'account', id: '1111' });
  expect(router.state.location.pathname).toBe('/more/meta');
});

test('nothing is asked until there is a key, and each refusal says what to do', async () => {
  let reply: MetaReply = { kind: 'no', why: 'bad_key' };
  const server = withPremium(() => reply);
  open('/more/meta/connect/2');
  const key = await field();
  await press('Revisar y guardar');
  expect(asked(server)).toEqual([]);
  await userEvent.type(key, KEY);
  const refusals: [MetaReply, RegExp][] = [
    [{ kind: 'no', why: 'bad_key' }, /Meta no reconoce esa clave/],
    [{ kind: 'no', why: 'more', extra: ['ads_management', 'pages_show_list'] }, /sirve para más que leer: ads_management y pages_show_list/],
    [{ kind: 'no', why: 'cannot_read' }, /no puede leer anuncios/],
    [{ kind: 'no', why: 'no_accounts' }, /no ve ninguna cuenta publicitaria/],
    [{ kind: 'no', why: 'proof' }, /pide una firma/],
    [{ kind: 'no', why: 'busy' }, /Inténtalo en una hora/],
    [{ kind: 'no', why: 'wait' }, /Espera unos segundos/],
    [{ kind: 'no', why: 'premium' }, /necesitas Premium, que viene pronto/],
    [{ kind: 'no', why: 'failed' }, /No se pudo hablar con Meta/],
  ];
  for (const [said, words] of refusals) {
    reply = said;
    await press('Revisar y guardar');
    expect(await screen.findByText(words)).toHaveAttribute('role', 'alert');
    expect(key).toHaveFocus();
    expect(key).toHaveValue(KEY);
  }
});

test('with no connection nothing is sent', async () => {
  const server = withPremium();
  open('/more/meta/connect/2');
  await userEvent.type(await field(), KEY);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await press('Revisar y guardar');
  expect(await screen.findByRole('alert')).toHaveTextContent('No hay conexión');
  expect(asked(server)).toEqual([]);
});

test('of several accounts one is chosen, and those that cannot be read say why', async () => {
  const server = withPremium(({ do: what }) => (what === 'account' ? { kind: 'no', why: 'failed' } : {
    kind: 'accounts', accounts: [SHOP, { ...SHOP, id: '2222', name: 'La otra', isWell: false }, { ...SHOP, id: '3333', name: 'La de México', currency: 'MXN' }],
  }));
  server.meta = metaRow({ account: null, account_name: null, currency: null, timezone: null, since: null, read_at: null });
  open('/more/meta');
  // It was left halfway.
  expect((await card('Falta elegir la cuenta')).getByRole('link', { name: 'Elegir la cuenta' })).toHaveAttribute('href', '/more/meta/connect/3');
  await follow('Elegir la cuenta');
  await title('¿De qué cuenta leemos?');
  await screen.findByRole('radio', { name: /La otra/ });
  expect(screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked)).toEqual([]);
  expect(screen.getByRole('radio', { name: /La de México/ })).toBeDisabled();
  expect(screen.getByText(/solo lee cuentas en la moneda de tu negocio o en dólares/)).toBeVisible();
  expect(screen.getByText(/Meta la tiene detenida/)).toBeVisible();
  await press('Usar esta cuenta');
  expect(await screen.findByRole('alert')).toHaveTextContent('Elige una cuenta.');
  await userEvent.click(screen.getByRole('radio', { name: /La otra/ }));
  await press('Usar esta cuenta');
  expect(await screen.findByText(/No se pudo hablar con Meta/)).toHaveAttribute('role', 'alert');
  expect(asked(server)).toEqual([{ do: 'accounts' }, { do: 'account', id: '2222' }]);
});

test('if the accounts cannot be read, it says why and can try again', async () => {
  let isWell = false;
  const server = withPremium(() => (isWell ? { kind: 'accounts', accounts: [SHOP] } : { kind: 'no', why: 'bad_key' }));
  server.meta = metaRow();
  open('/more/meta/connect/3');
  expect(await screen.findByText(/Meta no reconoce esa clave/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Poner otra clave' })).toHaveAttribute('href', '/more/meta/connect/2');
  isWell = true;
  await press('Volver a intentar');
  expect(await screen.findByRole('radio', { name: /Mi tienda/ })).toBeChecked();
});

test('there is no account to choose before the key', async () => {
  const server = withPremium();
  const router = open('/more/meta/connect/3');
  await title('Pega la clave');
  expect(router.state.location.pathname).toBe('/more/meta/connect/2');
  expect(asked(server)).toEqual([]);
});
