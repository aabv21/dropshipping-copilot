import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { LAMP, lampRunning } from '../../test/lamp.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, metaAdRow, metaRow, orderRow, testRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const RESULTS = '/radar/p-lamp/results';
const WHICH = '¿Cuál funciona mejor?';
const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const follow = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('link', { name })); };
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }));
const closed = () => waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });

describe('which one sells', () => {
  test('it says which is the best, which to turn off and why, up to which day', async () => {
    lampRunning();
    open('/radar/p-lamp');
    await follow('Los anuncios');
    const best = await card(WHICH);
    expect(best.text()).toContain('Verlo en acción');
    expect(best.text()).toContain('Cada pedido te cuesta $ 14.667. Puedes pagar hasta $ 25.936.');
    expect(best.text()).toContain('Apaga «El problema»Gastó $ 54.000 y trajo 1 pedido. Sin él, lo que queda de tu límite va para los otros dos.');
    expect(best.getByRole('link', { name: 'Apagarlo en Meta' })).toHaveAttribute('href', 'https://adsmanager.facebook.com/');

    const all = await card('Tus tres anuncios');
    expect(all.text()).toContain('Hasta el 23 de diciembre');
    expect(all.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual([
      'Verlo en acciónEl mejor$ 88.000, 14 conversaciones, 6 pedidos.Cada pedido costó $ 14.667.Ya tiene tres pedidos o más, y es el que menos cuesta.',
      'La confianzaAún es pronto$ 29.000, 4 conversaciones, 1 pedido.Cada pedido costó $ 29.000.Ha gastado poco para saberlo. Déjalo.',
      'El problemaApágalo$ 54.000, 9 conversaciones, 1 pedido.Cada pedido costó $ 54.000.Con ese dinero ya debían haber llegado 2.',
    ]);
    expect(all.text()).toContain('Hay 1 pedido que no dice de qué anuncio llegó.');
  });

  test('saying that one is off writes the day, touches nothing else, and can be undone', async () => {
    const server = lampRunning();
    open(RESULTS);
    await press('Ya lo apagué: El problema');
    await waitFor(() => { expect(screen.queryByText('Apaga «El problema»')).not.toBeInTheDocument(); });
    expect(await screen.findByRole('heading', { name: WHICH })).toHaveFocus();
    expect(server.campaigns[0]?.ads.map(({ stopped_on }) => stopped_on)).toEqual(['2026-12-23', null, null]);
    expect(server.calls.filter(({ method, path }) => method !== 'GET' && path !== '/rest/v1/profiles').map(({ path }) => path)).toEqual(['/rest/v1/ads']);
    expect((await card('Tus tres anuncios')).text()).toContain('El problemaApagado$ 54.000, 9 conversaciones, 1 pedido.Cada pedido costó $ 54.000.Lo apagaste el 23 de diciembre.');

    await press('Sigue prendido: El problema');
    expect(await screen.findByText('Apaga «El problema»')).toBeInTheDocument();
    expect(server.campaigns[0]?.ads[0]?.stopped_on).toBeNull();
  });

  test('when none of those still on is worth it, what has to stop is the test', async () => {
    lampRunning({ ads: { 1: { spent_minor: 80_000 }, 2: { stopped_on: '2026-12-22', spent_minor: 170_000 }, 3: { stopped_on: '2026-12-22' } } });
    open(RESULTS);
    const best = await card(WHICH);
    expect(best.text()).toContain('Para la pruebaNinguno de los anuncios que siguen prendidos se paga. Si paras hoy, guardas $ 74.000.');
    expect(best.queryByText('Apaga «El problema»')).not.toBeInTheDocument();
    expect(best.getByRole('link', { name: 'Parar la prueba' })).toHaveAttribute('href', '/radar/p-lamp?open=stop');
  });

  test('one that was turned off and got its orders later is worth turning on again', async () => {
    const server = lampRunning({ ads: { 2: { stopped_on: '2026-12-22' } } });
    open(RESULTS);
    const best = await card(WHICH);
    // Its orders are the only ones that say something, so it is still the one that works.
    expect(best.text()).toContain('Verlo en acciónCada pedido te cuesta $ 14.667.');
    expect(best.text()).toContain('Vuelve a prender «Verlo en acción»Gastó $ 88.000 y trajo 6 pedidos. Está apagado, y con esos pedidos sí se paga.');
    expect(best.text()).not.toContain('Para la prueba');
    expect(best.getByRole('link', { name: 'Prenderlo en Meta' })).toHaveAttribute('href', 'https://adsmanager.facebook.com/');
    expect((await card('Tus tres anuncios')).text()).toContain('Verlo en acciónApagado$ 88.000, 14 conversaciones, 6 pedidos.Cada pedido costó $ 14.667.Lo apagaste el 22 de diciembre.');

    await press('Ya lo prendí: Verlo en acción');
    await waitFor(() => { expect(server.campaigns[0]?.ads[1]?.stopped_on).toBeNull(); });
    expect(await screen.findByRole('heading', { name: WHICH })).toHaveFocus();
    await waitFor(() => { expect(screen.queryByText('Vuelve a prender «Verlo en acción»')).not.toBeInTheDocument(); });
  });

  test('at the limit nothing is turned on again', async () => {
    const server = lampRunning({ ads: { 2: { stopped_on: '2026-12-22' } } });
    server.entries = server.entries.map((entry) => ({ ...entry, amount_minor: 60_000, main_minor: 60_000 }));
    open(RESULTS);
    expect((await card(WHICH)).text()).toContain('¿Cuál funciona mejor?');
    expect(screen.queryByText(/Vuelve a prender/)).not.toBeInTheDocument();
  });

  test('before turning one off it asks where the orders with no ad came from', async () => {
    const server = lampRunning();
    // Brought from a file, a day later: they say nothing of an ad.
    server.orders.push(orderRow({ id: 'o-file', product_id: LAMP.id, amount_minor: 95_000, placed_on: '2026-12-22', note: 'guía 88', supplier_number: '70022', state: 'shipped', shipped_on: '2026-12-23' }));
    open(RESULTS);
    const best = await card(WHICH);
    expect(best.text()).toContain('¿Algún pedido es de «El problema»?Gastó $ 54.000 y trajo 1 pedido. Hay 2 pedidos que no dicen de qué anuncio llegaron: si no son suyos, apágalo.');
    expect(best.text()).not.toContain('Apaga «El problema»');
    await userEvent.click(best.getByRole('link', { name: 'Decir de cuál llegaron' }));

    const panel = await sheet('¿De qué anuncio llegaron?');
    // How to know it is said once, not under every order.
    expect(panel.getAllByText(/Mira el primer mensaje/)).toHaveLength(1);
    const file = within(panel.getByRole('group', { name: /95\.000/ }));
    expect(plain(panel.getByRole('group', { name: /95\.000/ }).textContent)).toContain('22 de diciembre. Pedido #70022. guía 88');
    await userEvent.click(file.getByRole('radio', { name: '3. La confianza' }));
    await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
    await closed();
    expect(server.orders.find(({ id }) => id === 'o-file')).toMatchObject({ campaign_id: 'c-lamp', ad_number: 3, amount_minor: 95_000, note: 'guía 88', state: 'shipped', shipped_on: '2026-12-23' });
    // The one that was left as it was still says nothing.
    expect(server.orders.find(({ id }) => id === 'o-9')).toMatchObject({ campaign_id: null, ad_number: null });
    expect(await screen.findByText('Apaga «El problema»')).toBeInTheDocument();
  });

  test('those orders go by day and by number, like the list of the supplier', async () => {
    const server = lampRunning();
    const told = (supplier_number: string, placed_on: string) => orderRow({ product_id: LAMP.id, amount_minor: 95_000, placed_on, supplier_number });
    server.orders.push(told('1002', '2026-12-22'), told('999', '2026-12-22'), told('1003', '2026-12-21'));
    open(`${RESULTS}?open=untold`);
    const groups = (await sheet('¿De qué anuncio llegaron?')).getAllByRole('group').map((group) => /Pedido #(\d+)/.exec(group.querySelector('legend')?.textContent ?? '')?.[1]);
    expect(groups.filter((number) => number !== undefined)).toEqual(['1003', '999', '1002']);
  });

  test('numbers of two days ago ask for new ones', async () => {
    const old = { counted_on: '2026-12-21' };
    lampRunning({ ads: { 1: old, 2: old, 3: old } });
    open(RESULTS);
    expect((await card('Tus tres anuncios')).text()).toContain('Estos números son del 21 de diciembre. Actualízalos antes de decidir.');
  });

  test('with nothing written it asks for the numbers and says nothing of any', async () => {
    const none = { spent_minor: null, contacts: null, counted_on: null };
    lampRunning({ ads: { 1: none, 2: none, 3: none } });
    open(RESULTS);
    const best = await card(WHICH);
    expect(best.text()).toContain('Aún no se sabe');
    expect(best.getByRole('link', { name: 'Escribir los números' })).toHaveAttribute('href', '/radar/p-lamp/results?open=count');
    expect((await card('Tus tres anuncios')).text()).not.toMatch(/\$|Hasta el/);
  });

  test('with no account of the product, it says what is missing', async () => {
    const server = lampRunning();
    server.checks = server.checks.map((check) => ({ ...check, cost: null }));
    open(RESULTS);
    const best = await card(WHICH);
    expect(best.text()).toContain('Aún no se sabeSin los números del producto no se sabe cuánto puedes pagar por cada pedido.');
    expect(best.getByRole('link', { name: 'Hacer las cuentas' })).toHaveAttribute('href', '/radar/p-lamp/check?open=numbers');
  });

  test('a shop gets clicks and not messages', async () => {
    lampRunning({ campaign: { channel: 'shop' } });
    open(RESULTS);
    expect((await card('Tus tres anuncios')).text()).toContain('$ 88.000, 14 clics, 6 pedidos.');
  });

  test('once the test is over it only says which one sold', async () => {
    const server = lampRunning();
    server.tests = [testRow({ id: 'c-lamp', product_id: LAMP.id, started_on: '2026-12-19', stopped_on: '2026-12-22', price: 99_900 })];
    open(RESULTS);
    const best = await card(WHICH);
    expect(best.text()).toContain('Verlo en acción');
    expect(best.text()).not.toMatch(/Apaga|Ya lo apagué|Para la prueba/);
    expect((await card('Tus tres anuncios')).text()).not.toMatch(/Apágalo|Déjalo|pronto/);
  });

  test('the texts are there as they were published', async () => {
    lampRunning({ ads: { 1: { text: 'Cura el sueño a $ 89.900.' } } });
    open(RESULTS);
    await follow('Ver los textos');
    expect(plain((await screen.findByRole('dialog', { name: 'Ver los textos' })).textContent)).toContain('1. El problemaCura el sueño a $ 89.900.');
  });
});

describe('where it is not', () => {
  test('a test with no ads from here has no such part', async () => {
    const server = lampRunning();
    server.campaigns = [];
    const router = open(RESULTS);
    await screen.findByRole('heading', { name: '¿Cómo va la prueba?' });
    expect(router.state.location.pathname).toBe('/radar/p-lamp');
    expect(screen.queryByRole('link', { name: 'Los anuncios' })).not.toBeInTheDocument();
  });

  test('Home and the page of the test say it too, with the way there', async () => {
    lampRunning();
    const router = open('/');
    const mine = await card('Tus pruebas');
    expect(mine.text()).toContain('Apaga «El problema»: gastó $ 54.000 y trajo 1 pedido.');
    await userEvent.click(mine.getByRole('link', { name: 'Ver los anuncios' }));
    expect(router.state.location.pathname).toBe('/radar/p-lamp/results');
    await follow('La prueba');
    expect((await card('¿Cómo va la prueba?')).text()).toContain('Apaga «El problema»: gastó $ 54.000 y trajo 1 pedido.');
  });
});

describe('the numbers of Meta', () => {
  const type = async (panel: Awaited<ReturnType<typeof sheet>>, ad: string, field: string, value: string) => {
    const input = within(await panel.findByRole('group', { name: ad })).getByLabelText(field);
    await userEvent.clear(input);
    if (value !== '') await userEvent.type(input, value);
  };
  const before = { spent_minor: null, contacts: null, counted_on: null };
  /** Nothing copied yet, and one day with no ads written. */
  const uncounted = () => {
    const server = lampRunning({ ads: { 1: before, 2: before, 3: before } });
    server.entries = server.entries.map((entry) => (entry.day === '2026-12-22' ? { ...entry, day: '2026-12-21' } : entry));
    return server;
  };
  const fill = async (panel: Awaited<ReturnType<typeof sheet>>) => {
    await type(panel, '1. El problema', 'Importe gastado', '54.000');
    await type(panel, '1. El problema', 'Conversaciones', '9');
    await type(panel, '2. Verlo en acción', 'Importe gastado', '88.000');
    await type(panel, '3. La confianza', 'Importe gastado', '29.000');
  };

  test('what is missing in the accounts is offered, written once, and the days before are complete', async () => {
    const server = uncounted();
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    expect(panel.queryByText(/Suman/)).not.toBeInTheDocument();
    await fill(panel);
    expect(plain(panel.getByText(/Suman/).textContent)).toBe('Suman $ 171.000. En tus cuentas hay $ 136.000 de publicidad: faltan $ 35.000 por anotar.');
    // The accounts write it, but the connection is lost before they say so.
    const send = fetch;
    vi.stubGlobal('fetch', vi.fn((...request: Parameters<typeof fetch>) => {
      server.loseAnswer = server.entries.length === 4 && (request[0] as string).includes('add_entry');
      return send(...request);
    }));
    await userEvent.click(panel.getByRole('button', { name: 'Guardar y anotar lo que falta' }));
    expect(await panel.findByRole('alert')).toBeInTheDocument();
    await userEvent.dblClick(panel.getByRole('button', { name: /^Guardar/ }));
    await closed();
    expect(server.campaigns[0]?.ads).toMatchObject([{ spent_minor: 54_000, contacts: 9, counted_on: '2026-12-23' }, { spent_minor: 88_000, contacts: null }, { spent_minor: 29_000 }]);
    expect(server.entries.slice(4)).toMatchObject([{ type: 'ad_spend', day: '2026-12-23', amount_minor: 35_000, product_id: LAMP.id }]);
    expect(server.tests[0]?.ads_complete_to).toBe('2026-12-22');

    await follow('Actualizar los números');
    const again = await sheet('Actualizar los números');
    expect(plain(again.getByText(/Suman/).textContent)).toBe('Suman $ 171.000, lo mismo que hay en tus cuentas.');
    expect(again.queryByRole('button', { name: /anotar/ })).not.toBeInTheDocument();
  });

  test('copying them by hand counts what is in the accounts, and not what is only in Meta', async () => {
    const server = uncounted();
    server.metaPending = [{ product_id: LAMP.id, day: '2026-12-23', main_minor: 9_000 }];
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    expect(plain(panel.getByText(/Suman/).textContent)).toBe('Suman $ 171.000. En tus cuentas hay $ 136.000 de publicidad: faltan $ 35.000 por anotar.');
  });

  test('what Meta says of a day that waits for an answer is already counted', async () => {
    const server = uncounted();
    server.metaPending = [{ product_id: LAMP.id, day: '2026-12-22', main_minor: 5_000 }, { product_id: LAMP.id, day: '2026-12-23', main_minor: 9_000 }];
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    expect(plain(panel.getByText(/Suman/).textContent)).toContain('faltan $ 30.000 por anotar');
  });

  test('only saving them leaves the accounts as they were', async () => {
    const server = uncounted();
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    await userEvent.click(panel.getByRole('button', { name: 'Solo guardar' }));
    await closed();
    expect(server.campaigns[0]?.ads[1]).toMatchObject({ spent_minor: 88_000 });
    expect(server.entries).toHaveLength(4);
    expect(server.tests[0]?.ads_complete_to).toBeNull();
  });

  test('ads written with no product may be these, so writing them again is not what it proposes', async () => {
    const server = uncounted();
    server.entries = server.entries.map((entry) => ({ ...entry, product_id: null }));
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    expect(plain(panel.getByText(/sin producto/).textContent)).toBe('En esos días hay $ 136.000 de publicidad sin producto. Si es de esta prueba, ponle el producto primero: si no, quedaría dos veces. Ver tus cuentas');
    expect(panel.getByRole('link', { name: 'Ver tus cuentas' })).toHaveAttribute('href', '/ledger');
    // The first button is the one that Enter presses.
    expect(panel.getAllByRole('button', { name: /^(Solo guardar|Guardar)/ }).map(({ textContent }) => textContent)).toEqual(['Solo guardar', 'Guardar y anotar lo que falta']);
    await type(panel, '3. La confianza', 'Importe gastado', '29.000{Enter}');
    await closed();
    expect(server.entries).toHaveLength(4);
    expect(server.campaigns[0]?.ads[1]).toMatchObject({ spent_minor: 88_000 });
  });

  test('ads of another product, or of other days, say nothing here', async () => {
    const server = uncounted();
    server.entries.push(entryRow({ product_id: null, day: '2026-12-10', amount_minor: 40_000 }), entryRow({ product_id: null, day: '2026-12-20', amount_minor: 9_000, type: 'tool' }));
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    expect(panel.queryByText(/sin producto/)).not.toBeInTheDocument();
  });

  test('less than what is in the accounts writes nothing, and says so', async () => {
    const server = lampRunning();
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await type(panel, '2. Verlo en acción', 'Importe gastado', '8.000');
    expect(plain(panel.getByText(/Suman/).textContent)).toBe('Suman $ 91.000, y en tus cuentas hay $ 136.000 de publicidad. Mira si anotaste algo dos veces: la app no cambia tus cuentas.');
    await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
    await closed();
    expect(server.entries).toHaveLength(4);
    expect(server.campaigns[0]?.ads[1]).toMatchObject({ spent_minor: 8_000, contacts: 14 });
  });

  test('an empty amount is not a zero, and a zero is an answer', async () => {
    const server = uncounted();
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    await type(panel, '3. La confianza', 'Importe gastado', '');
    await userEvent.click(panel.getByRole('button', { name: 'Guardar' }));
    expect(panel.getByRole('alert')).toHaveTextContent('Escribe cuánto gastó. Si no gastó nada, pon 0.');
    expect(within(panel.getByRole('group', { name: '3. La confianza' })).getByLabelText('Importe gastado')).toHaveFocus();
    await type(panel, '3. La confianza', 'Importe gastado', '0');
    await type(panel, '1. El problema', 'Conversaciones', 'muchas');
    await userEvent.click(panel.getByRole('button', { name: 'Solo guardar' }));
    expect(panel.getByRole('alert')).toHaveTextContent('Escríbelo solo con números, o déjalo vacío.');
    await type(panel, '1. El problema', 'Conversaciones', '');
    await userEvent.click(panel.getByRole('button', { name: 'Solo guardar' }));
    await closed();
    expect(server.campaigns[0]?.ads).toMatchObject([{ spent_minor: 54_000, contacts: null }, { spent_minor: 88_000 }, { spent_minor: 0 }]);
  });

  test('after the test stopped, what is missing goes on its last day', async () => {
    const server = uncounted();
    server.tests = server.tests.map((row) => ({ ...row, stopped_on: '2026-12-22' }));
    open(`${RESULTS}?open=count`);
    const panel = await sheet('Actualizar los números');
    await fill(panel);
    await userEvent.click(panel.getByRole('button', { name: 'Guardar y anotar lo que falta' }));
    await closed();
    expect(server.entries[4]).toMatchObject({ day: '2026-12-22', amount_minor: 35_000 });
  });
});

describe('the question of each order', () => {
  const ASKED = '¿De qué anuncio llegó?';
  const NEW = '/ledger/orders?open=new&product=p-lamp';

  test('it is asked while its ads were out, and not knowing is an answer', async () => {
    const server = lampRunning();
    open(NEW);
    const ads = within(await screen.findByRole('group', { name: ASKED }));
    expect(ads.getAllByRole('radio').map((radio) => radio.parentElement?.textContent)).toEqual(['1. El problema', '2. Verlo en acción', '3. La confianza', 'No sé']);
    expect(ads.getByRole('radio', { name: 'No sé' })).toBeChecked();
    expect(screen.getByText('Mira el primer mensaje de tu cliente: termina con el número, como «(anuncio 1)».')).toBeVisible();

    // From before the ads, it can't have come from one of them.
    const day = screen.getByLabelText('Qué día lo pidieron');
    await userEvent.clear(day);
    await userEvent.type(day, '2026-12-18');
    expect(screen.queryByRole('group', { name: ASKED })).not.toBeInTheDocument();
    await userEvent.clear(day);
    await userEvent.type(day, '2026-12-20');

    await userEvent.click(screen.getByRole('radio', { name: '2. Verlo en acción' }));
    await userEvent.type(screen.getByLabelText('Cuánto paga el cliente'), '99900');
    await press('Guardar venta');
    await closed();
    expect(server.orders.at(-1)).toMatchObject({ product_id: LAMP.id, placed_on: '2026-12-20', campaign_id: 'c-lamp', ad_number: 2 });
  });

  test('one saved with "I don’t know" says no ad, and can say it later', async () => {
    const server = lampRunning();
    open('/ledger/orders?open=o-1');
    expect(await screen.findByText('Llegó por el anuncio 2, «Verlo en acción».')).toBeVisible();
    await press('Cambiar el pedido');
    expect(await screen.findByRole('radio', { name: '2. Verlo en acción' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'No sé' }));
    await press('Guardar cambios');
    await waitFor(() => { expect(server.orders[0]).toMatchObject({ campaign_id: null, ad_number: null }); });
  });

  test('changing an order while the ads can’t be read keeps the one it had', async () => {
    const server = lampRunning();
    const send = fetch;
    vi.stubGlobal('fetch', vi.fn((...request: Parameters<typeof fetch>) => ((request[0] as string).includes('/rest/v1/campaigns') ? Promise.reject(new TypeError('no network')) : send(...request))));
    open('/ledger/orders?open=o-1');
    await press('Cambiar el pedido');
    await userEvent.type(await screen.findByLabelText('Guía o nota (opcional)'), 'guía 9');
    await press('Guardar cambios');
    await waitFor(() => { expect(server.orders[0]).toMatchObject({ note: 'guía 9', campaign_id: 'c-lamp', ad_number: 2 }); });
  });

  test('a product with no ads, or with ads that never came out, asks nothing', async () => {
    const server = lampRunning();
    server.tests = [];
    open(NEW);
    await screen.findByLabelText('Cuánto paga el cliente');
    await screen.findByRole('option', { name: LAMP.name });
    expect(screen.queryByRole('group', { name: ASKED })).not.toBeInTheDocument();
  });
});

describe('what Meta tells by itself', () => {
  const byMeta = (row: Parameters<typeof metaRow>[0] = {}, ad_number: number | null = 1) => {
    const server = lampRunning();
    server.premium = true;
    server.meta = metaRow(row);
    server.metaAds = [metaAdRow({ place: 'product', product_id: LAMP.id, ad_number })];
    return server;
  };

  test('says when it was read, and nobody has to copy it', async () => {
    byMeta();
    open(RESULTS);
    const all = await card('Tus tres anuncios');
    await waitFor(() => { expect(all.text()).toContain('Lo dice Meta. Leído hoy, 10:20'); });
    expect(all.text()).not.toContain('Hasta el');
    expect(all.queryByRole('link', { name: 'Actualizar los números' })).toBeNull();
    expect(all.getByRole('link', { name: 'Tus anuncios en Meta' })).toHaveAttribute('href', '/more/meta');
  });

  test.each([
    ['the key stopped', { trouble: 'key' as const, trouble_at: '2026-12-23T16:00:00Z' }, 1], ['it does not say which of them each one is', {}, null], ['it was read on another day than the numbers', { read_at: '2026-12-22T15:00:00Z' }, 1],
  ])('when %s, they are copied as always', async (_why, row, number) => {
    byMeta(row, number);
    open(RESULTS);
    expect((await card('Tus tres anuncios')).getByRole('link', { name: 'Actualizar los números' })).toBeVisible();
    await new Promise((done) => { setTimeout(done, 50); });
    expect((await card('Tus tres anuncios')).text()).toContain('Hasta el 23 de diciembre');
  });
});
