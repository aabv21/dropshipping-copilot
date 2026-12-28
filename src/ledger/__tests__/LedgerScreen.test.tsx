import 'fake-indexeddb/auto';

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { App } from '../../app/App.tsx';
import { routes } from '../../app/routes.tsx';
import { clearCache } from '../../lib/offlineCache.ts';
import { profile } from '../../test/profile.ts';
import { entryRow, fakeServer, reversal } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';

const RATE = [{ day: '2026-12-23', rate: 3_472.7 }];
const BRUSH = { id: 'p-brush', name: 'Cepillo de vapor' };
const CABLES = { id: 'p-cables', name: 'Organizador de cables' };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open(path = '/ledger') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} />);
  return router;
}
function ledger(rates = RATE) {
  const server = fakeServer(profile, rates);
  server.products = [BRUSH, CABLES];
  return server;
}
/** The list of one day, by its heading. */
const day = async (name: string) => within((await screen.findByRole('heading', { name })).closest('section') as HTMLElement);
async function retype(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  await userEvent.type(field, text);
}
const total = (name: string) => screen.getByRole('rowheader', { name }).nextElementSibling?.textContent.replace(/\s/g, ' ');
const sheet = async (name = 'Registrar un movimiento') => within(await screen.findByRole('dialog', { name }));
const closed = () => waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
const adsForm = async () => {
  open('/ledger?open=new');
  const form = await sheet();
  await userEvent.click(form.getByLabelText('Publicidad'));
  return form;
};

test('a test that is about to stop opens it on its ads, with its product chosen', async () => {
  const server = ledger();
  open(`/ledger?open=ads&product=${BRUSH.id}`);
  const form = await sheet();
  expect(form.getByLabelText('Publicidad')).toBeChecked();
  await userEvent.type(form.getByLabelText('Cuánto'), '30.000');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries.at(-1)).toMatchObject({ type: 'ad_spend', amount_minor: 30_000, product_id: BRUSH.id });
});

test('the month shows each day, newest first, with what it was for and what is left', async () => {
  const server = ledger();
  server.entries = [
    entryRow({ type: 'product_cost', day: '2026-12-12', main_minor: 112_000, amount_minor: 112_000, product_id: BRUSH.id, note: '4 unidades' }),
    entryRow({ type: 'ad_spend', amount_minor: 1_200, currency: 'USD', rate: 3_472.7, rate_day: '2026-12-23', rate_source: 'official', main_minor: 41_672, product_id: CABLES.id }),
    entryRow({ type: 'other_income', day: '2026-12-22', amount_minor: 200_000 }),
  ];
  open();
  const today = await day('Hoy, 23 de diciembre');
  expect(today.getByText('Organizador de cables')).toBeVisible();
  expect(today.getByText('US$ 12,00 a $ 3.472,70, tasa oficial del 23 de diciembre')).toBeVisible();
  expect(today.getByText('-$ 41.672')).toBeVisible();
  expect((await day('Ayer, 22 de diciembre')).getByText('+$ 200.000')).toBeVisible();
  expect((await day('Sábado, 12 de diciembre')).getByText('4 unidades')).toBeVisible();
  expect(screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent).slice(0, 4)).toEqual(['Diciembre de 2026', 'Hoy, 23 de diciembre', 'Ayer, 22 de diciembre', 'Sábado, 12 de diciembre']);
  expect([total('Entró'), total('Salió'), total('Te quedó')]).toEqual(['$ 200.000', '-$ 153.672', '$ 46.328']);
});

test('a correction shows what it said before, a cancelled entry says it does not count, and the total has only what is right', async () => {
  const server = ledger();
  const typo = entryRow({ type: 'tool', day: '2026-12-22', amount_minor: 95_000 });
  const mistake = entryRow({ type: 'product_cost', day: '2026-12-22', amount_minor: 28_000 });
  server.entries = [typo, reversal(typo), entryRow({ type: 'tool', day: '2026-12-22', amount_minor: 59_000, replaces: typo.id }), mistake, reversal(mistake)];
  open();
  const list = await day('Ayer, 22 de diciembre');
  expect(list.getAllByRole('listitem')).toHaveLength(2);
  expect(list.getByText('Escribiste $ 95.000 y lo cambiaste el 23 de diciembre. Los dos quedan en el historial.')).toBeVisible();
  expect(list.getByText('Anulado el 23 de diciembre. No cuenta.')).toBeVisible();
  expect(list.getByText('-$ 28.000').tagName).toBe('DEL');
  expect(total('Salió')).toBe('-$ 59.000');
});

test('a month with more entries than one answer can carry still adds up', async () => {
  const server = ledger();
  server.entries = Array.from({ length: 2_001 }, () => entryRow({ day: '2026-12-01' }));
  open();
  await screen.findByRole('rowheader', { name: 'Salió' }, { timeout: 5_000 });
  expect(total('Salió')).toBe('-$ 2.001.000');
}, 15_000);

test('it can show only what came in, or only what went out', async () => {
  const server = ledger();
  server.entries = [entryRow({ type: 'tool' }), entryRow({ type: 'other_income' })];
  open();
  await userEvent.click(await screen.findByLabelText('Entradas'));
  expect(screen.getByText('Otro ingreso')).toBeVisible();
  expect(screen.queryByText('Herramienta')).not.toBeInTheDocument();
  await userEvent.click(screen.getByLabelText('Gastos'));
  expect(screen.queryByText('Otro ingreso')).not.toBeInTheDocument();
  expect(screen.getByText('Herramienta')).toBeVisible();
});

test('the months before are one tap away, and there is no going to the future', async () => {
  const server = ledger();
  server.entries = [entryRow({ type: 'tool', day: '2026-11-30' })];
  open();
  expect(await screen.findByText('No hay movimientos en diciembre de 2026.')).toBeVisible();
  expect(screen.queryByRole('link', { name: /enero/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('link', { name: 'Noviembre de 2026' }));
  expect(await screen.findByText('Herramienta')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Diciembre de 2026' })).toBeVisible();
});

test('a cost is recorded on one screen, with the keyboard alone', async () => {
  const server = ledger();
  const router = open();
  (await screen.findByRole('link', { name: 'Registrar' })).focus();
  await userEvent.keyboard('{Enter}');
  const form = await sheet();
  form.getByLabelText('Producto').focus();
  await userEvent.keyboard(' {Tab}112.000{Tab}{Tab}{Tab}{Tab}');
  expect(form.getByRole('button', { name: 'Guardar movimiento' })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await closed();
  expect((await day('Hoy, 23 de diciembre')).getByText('-$ 112.000')).toBeVisible();
  expect(server.entries).toMatchObject([{ type: 'product_cost', day: '2026-12-23', amount_minor: 112_000, currency: 'COP', product_id: null }]);
  expect(router.state.location.search).toBe('');
});

test('less common costs have their own name', async () => {
  const server = ledger();
  open('/ledger?open=new');
  const form = await sheet();
  await userEvent.click(form.getByLabelText('Otro'));
  await userEvent.selectOptions(form.getByLabelText('Qué fue'), 'Comisión de la plataforma');
  await userEvent.type(form.getByLabelText('Cuánto'), '7.200');
  await userEvent.selectOptions(form.getByLabelText('Para qué producto'), 'Cepillo de vapor');
  await userEvent.click(form.getByRole('button', { name: 'Agregar una nota' }));
  expect(form.getByLabelText('Nota')).toHaveFocus();
  await userEvent.type(form.getByLabelText('Nota'), ' Mercado Libre ');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toMatchObject([{ type: 'platform_fee', amount_minor: 7_200, product_id: BRUSH.id, note: 'Mercado Libre' }]);
});

test('an amount that could mean two things is asked again, not guessed', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '1.5{Enter}');
  expect(form.getByRole('alert')).toHaveTextContent('No sabemos si son $ 1.500 o $ 1.500.000. Escribe el monto completo, por ejemplo 1.500.');
  expect(form.getByLabelText('Cuánto')).toHaveFocus();
  await userEvent.clear(form.getByLabelText('Cuánto'));
  await userEvent.type(form.getByLabelText('Cuánto'), '0{Enter}');
  expect(form.getByRole('alert')).toHaveTextContent('Escribe el monto en pesos, sin centavos.');
  expect(server.entries).toEqual([]);
});

test('a day that has not come yet is refused', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '1.500');
  await userEvent.clear(form.getByLabelText('Qué día'));
  await userEvent.type(form.getByLabelText('Qué día'), '2026-12-24{Enter}');
  expect(form.getByRole('alert')).toHaveTextContent('Elige hoy o un día anterior.');
  expect(form.getByLabelText('Qué día')).toHaveFocus();
  expect(server.entries).toEqual([]);
});

test('a cost in dollars says how many pesos it is, and at which rate, before saving', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.click(form.getByLabelText('Dólares'));
  await userEvent.type(form.getByLabelText('Cuánto'), '12');
  expect(await form.findByText(/^Son/)).toHaveTextContent('Son $ 41.672, a $ 3.472,70 por dólar: la tasa oficial del 23 de diciembre.');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toMatchObject([{ amount_minor: 1_200, currency: 'USD', main_minor: 41_672, rate_source: 'official' }]);
});

test('with the rate the person was charged, that one is used', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.click(form.getByLabelText('Dólares'));
  await userEvent.type(form.getByLabelText('Cuánto'), '12');
  await userEvent.click(await form.findByRole('button', { name: 'Me cobraron con otra tasa' }));
  expect(form.getByLabelText('Pesos por cada dólar')).toHaveFocus();
  await userEvent.type(form.getByLabelText('Pesos por cada dólar'), '3.600,50');
  expect(form.getByText(/^Son/)).toHaveTextContent('Son $ 43.206.');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toMatchObject([{ rate: 3_600.5, rate_source: 'own', main_minor: 43_206 }]);
});

test('with no official rate it asks for one instead of guessing', async () => {
  const server = ledger([]);
  const form = await adsForm();
  await userEvent.click(form.getByLabelText('Dólares'));
  await userEvent.type(form.getByLabelText('Cuánto'), '12');
  expect(await form.findByText('No tenemos la tasa oficial de ese día. Escribe cuánto te cobraron por cada dólar.')).toBeVisible();
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  expect(form.getByRole('alert')).toHaveTextContent('Escribe cuántos pesos costó cada dólar');
  expect(form.getByLabelText('Pesos por cada dólar')).toHaveFocus();
  expect(server.entries).toEqual([]);
});

test('when the answer is lost, saving again leaves one entry', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No llegó la respuesta, y no sabemos si se guardó. Guarda otra vez: no quedará dos veces.');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toHaveLength(1);
});

test('when the answer is lost and the amount changes, the person learns which one was saved', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await form.findByRole('alert');
  await userEvent.type(form.getByLabelText('Cuánto'), '{Backspace}1');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await waitFor(() => { expect(form.getByRole('alert')).toHaveTextContent('Tu primer intento sí se guardó, con lo que habías escrito antes. Cierra, búscalo en la lista y corrígelo.'); });
  expect(server.entries).toMatchObject([{ amount_minor: 38_000 }]);
});

test('with no connection nothing typed is lost', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  const device = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No se guardó porque no hay conexión');
  expect(form.getByLabelText('Cuánto')).toHaveValue('38.000');
  device.mockRestore();
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toHaveLength(1);
});

test('a product that is not on the list is added from the same form', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  await userEvent.selectOptions(form.getByLabelText('Para qué producto'), 'Agregar un producto…');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  expect(form.getByRole('alert')).toHaveTextContent('Escribe el nombre del producto.');
  await userEvent.type(form.getByLabelText('Nombre del producto'), ' Lámpara galaxia ');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.products.map(({ name }) => name)).toContain('Lámpara galaxia');
  expect(server.entries[0]?.product_id).toBe(server.products[2]?.id);
  expect((await day('Hoy, 23 de diciembre')).getByText('Lámpara galaxia')).toBeVisible();
});

test('a product written again, even in capitals or from another device, is the same product', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  await userEvent.selectOptions(form.getByLabelText('Para qué producto'), 'Agregar un producto…');
  await userEvent.type(form.getByLabelText('Nombre del producto'), 'LÁMPARA GALAXIA');
  server.products.push({ id: 'p-lamp', name: 'Lámpara galaxia' });
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.products).toHaveLength(3);
  expect(server.entries[0]?.product_id).toBe('p-lamp');
});

test('an entry saved in another month takes the person there', async () => {
  ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '38.000');
  await userEvent.clear(form.getByLabelText('Qué día'));
  await userEvent.type(form.getByLabelText('Qué día'), '2026-11-30');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect((await day('Lunes, 30 de noviembre')).getByText('-$ 38.000')).toBeVisible();
});

test('correcting starts from what was saved and keeps both amounts', async () => {
  const server = ledger();
  const saved = entryRow({ type: 'tool', day: '2026-12-22', amount_minor: 95_000, note: 'Editor de video' });
  server.entries = [saved];
  open();
  await userEvent.click(await screen.findByRole('link', { name: /Herramienta/ }));
  const detail = await sheet('Herramienta');
  expect(detail.getByText('Editor de video')).toBeVisible();
  await userEvent.click(detail.getByRole('button', { name: 'Corregir' }));
  const amount = (await sheet('Corregir')).getByLabelText('Cuánto');
  expect(amount).toHaveValue('95.000');
  await userEvent.clear(amount);
  await userEvent.type(amount, '59.000{Enter}');
  await closed();
  expect(server.entries).toMatchObject([{ id: saved.id }, { reverses: saved.id }, { replaces: saved.id, type: 'tool', day: '2026-12-22', amount_minor: 59_000, note: 'Editor de video' }]);

  await userEvent.click(await screen.findByRole('link', { name: /Herramienta/ }));
  const history = within((await sheet('Herramienta')).getByRole('list', { name: 'Historial' })).getAllByRole('listitem').map(({ textContent }) => textContent.replace(/\s/g, ' '));
  expect(history).toEqual(['Lo registraste el 23 de diciembre-$ 95.000', 'Lo corregiste el 23 de diciembre-$ 59.000']);
});

test('saving a correction that changes nothing adds nothing', async () => {
  const server = ledger();
  server.entries = [entryRow({ type: 'tool', currency: 'USD', amount_minor: 1_250, rate: 3_600.5, rate_day: '2026-12-23', rate_source: 'own', main_minor: 45_006, product_id: CABLES.id })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: /Herramienta/ }));
  await userEvent.click((await sheet('Herramienta')).getByRole('button', { name: 'Corregir' }));
  const form = await sheet('Corregir');
  expect(form.getByLabelText('Cuánto')).toHaveValue('12,50');
  expect(form.getByLabelText('Pesos por cada dólar')).toHaveValue('3.600,50');
  await userEvent.click(form.getByRole('button', { name: 'Guardar corrección' }));
  await closed();
  expect(server.entries).toHaveLength(1);
});

test('when the answer to a correction is lost and the first amount is written again, the person learns which one was saved', async () => {
  const server = ledger();
  server.entries = [entryRow({ amount_minor: 95_000 })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: /Publicidad/ }));
  await userEvent.click((await sheet('Publicidad')).getByRole('button', { name: 'Corregir' }));
  const form = await sheet('Corregir');
  await retype(form.getByLabelText('Cuánto'), '59.000');
  server.loseAnswer = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar corrección' }));
  expect(await form.findByRole('alert')).toHaveTextContent('No llegó la respuesta');
  await retype(form.getByLabelText('Cuánto'), '95.000');
  await userEvent.click(form.getByRole('button', { name: 'Guardar corrección' }));
  await waitFor(() => { expect(form.getByRole('alert')).toHaveTextContent('Tu primer intento sí se guardó'); });
});

test('a product added from the form does not wait for the list of products', async () => {
  const server = ledger();
  const form = await adsForm();
  await userEvent.type(form.getByLabelText('Cuánto'), '12.500');
  await userEvent.selectOptions(await form.findByLabelText('Para qué producto'), 'Agregar un producto…');
  await userEvent.type(form.getByLabelText('Nombre del producto'), 'Lámpara');
  server.readsHang = true;
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await closed();
  expect(server.entries).toMatchObject([{ product_id: server.products.find(({ name }) => name === 'Lámpara')?.id }]);
  await userEvent.click(screen.getAllByRole('link', { name: /^Registrar/ })[0] as HTMLElement);
  const next = await sheet();
  await userEvent.click(next.getByLabelText('Publicidad'));
  expect(within(next.getByLabelText('Para qué producto')).getByRole('option', { name: 'Lámpara' })).toBeInTheDocument();
});

test('someone else’s correction in the meantime is explained, and not lost', async () => {
  const server = ledger();
  const saved = entryRow({ type: 'tool', amount_minor: 95_000 });
  server.entries = [saved];
  open(`/ledger?open=${saved.id}`);
  await userEvent.click((await sheet('Herramienta')).getByRole('button', { name: 'Corregir' }));
  server.entries.push(reversal(saved), entryRow({ type: 'tool', amount_minor: 60_000, replaces: saved.id }));
  const form = await sheet('Corregir');
  await userEvent.type(form.getByLabelText('Cuánto'), '{Backspace}1{Enter}');
  await waitFor(() => { expect(form.getByRole('alert')).toHaveTextContent('Este movimiento ya se había corregido, quizá en otro dispositivo. Cierra y mira cómo quedó.'); });
  await userEvent.click(form.getByRole('button', { name: 'Cerrar' }));
  await closed();
  expect((await day('Hoy, 23 de diciembre')).getByText('-$ 60.000')).toBeVisible();
});

test('cancelling asks first, and the entry stops counting', async () => {
  const server = ledger();
  server.entries = [entryRow({ type: 'tool', amount_minor: 95_000 }), entryRow({ type: 'tax' })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: /Herramienta/ }));
  const detail = await sheet('Herramienta');
  await userEvent.click(detail.getByRole('button', { name: 'Anular' }));
  expect(server.entries).toHaveLength(2);
  await userEvent.click(detail.getByRole('button', { name: 'Sí, anular' }));
  await closed();
  expect(await screen.findByText('Anulado el 23 de diciembre. No cuenta.')).toBeVisible();
  expect(total('Salió')).toBe('-$ 1.000');

  await userEvent.click(screen.getByRole('link', { name: /Herramienta/ }));
  const cancelled = await sheet('Herramienta');
  expect(cancelled.queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument();
  expect(cancelled.getByText('Lo anulaste el 23 de diciembre')).toBeVisible();
});

test('what an order wrote is changed in the order', async () => {
  const server = ledger();
  server.entries = [entryRow({ type: 'sale', order_id: 'o-1', amount_minor: 89_900 })];
  open();
  await userEvent.click(await screen.findByRole('link', { name: /Venta entregada/ }));
  const detail = await sheet('Venta entregada');
  expect(detail.getByText('Viene de un pedido: cambia cuando cambia el pedido.')).toBeVisible();
  expect(detail.queryByRole('button', { name: 'Corregir' })).not.toBeInTheDocument();
});
