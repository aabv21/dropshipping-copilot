import { onlineManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Asked, Reply } from '../../../supabase/functions/_shared/assistant/types.ts';
import { BRUSH, december } from '../../test/december.ts';
import { arrive, open, plain } from '../../test/screen.tsx';
import { running, VACUUM } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ANSWER: Reply = { kind: 'answer', text: 'Con ese precio no te conviene.', facts: [{ about: VACUUM.id, fact: { key: 'what_if', price: 70_000, cost: 38_000, beforeAds: 9_000, adsNeeded: 24_000, guessedAds: true, works: false } }], draft: null };
const SPENT: Reply = { kind: 'answer', text: '¿Lo guardo así?', facts: [], draft: { do: 'entry', type: 'ad_spend', amount: 45_000, day: '2026-12-22', product: VACUUM.id } };

/** With the assistant on, and what it says to each message. */
function withAssistant(...replies: (Reply | Promise<Reply>)[]) {
  const server = running();
  const asked: Asked[] = [];
  server.assistant.is_on = true;
  server.assist = (message) => { asked.push(message); return replies.shift() ?? { kind: 'refused' }; };
  return { server, asked };
}
const ask = async () => {
  await userEvent.click(await screen.findByRole('link', { name: 'Preguntar' }));
  return within(await screen.findByRole('dialog', { name: 'Pregúntale a la app' }));
};
const write = async (text: string) => {
  await userEvent.type(screen.getByLabelText('Tu pregunta'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Preguntar' }));
};
const last = () => plain(within(screen.getByRole('log')).getAllByRole('listitem').filter((item) => item.parentElement?.className === 'talk').at(-1)?.textContent) ?? '';
const button = (name: string | RegExp) => within(screen.getByRole('dialog')).getByRole('button', { name });

test('off, nothing changes and nobody else is asked', async () => {
  const server = running();
  open('/');
  const panel = await ask();
  expect(panel.getByText('Responde con lo que tienes en tus cuentas.')).toBeVisible();
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(last()).toContain('Esa todavía no la sé responder.'); });
  expect(server.calls.map(({ path }) => path)).not.toContain('/functions/v1/ask');
});

test('on, it says before the first message who reads it', async () => {
  withAssistant();
  open('/');
  const panel = await ask();
  expect(await panel.findByText(/Lo que escribes lo lee un asistente de inteligencia artificial/)).toBeVisible();
  expect(panel.getByRole('link', { name: 'Qué recibe' })).toHaveAttribute('href', '/privacy');
});

test('a question of the list is answered by the app, tapped or written, and costs no message', async () => {
  const { server, asked } = withAssistant();
  Object.assign(server, december(), { products: [BRUSH, VACUUM] });
  open('/');
  const panel = await ask();
  await panel.findByText(/inteligencia artificial/);
  await userEvent.click(button('¿Cuánto me quedó este mes?'));
  await write('como van mis pruebas');
  await waitFor(() => { expect(last()).toContain('¿Cómo van mis pruebas?'); });
  expect(asked).toEqual([]);
});

test('if the app took it for another question, the assistant can have it', async () => {
  const { asked } = withAssistant(ANSWER);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('como van mis pruebas comparadas con otras');
  await userEvent.click(await screen.findByRole('button', { name: 'No era eso: preguntarle al asistente' }));
  await waitFor(() => { expect(last()).toContain('Con ese precio no te conviene.'); });
  expect(asked[0]).toMatchObject({ text: 'como van mis pruebas comparadas con otras', turns: [] });
  // One question, and not the wrong one next to it.
  expect(screen.queryByRole('heading', { name: '¿Cómo van mis pruebas?' })).not.toBeInTheDocument();
});

test('anything else goes to the assistant, with where the person is and what was said before', async () => {
  const { asked } = withAssistant(ANSWER, { kind: 'refused' }, ANSWER);
  open(`/radar/${VACUUM.id}`);
  await (await ask()).findByText(/inteligencia artificial/);
  await write('y si la vendo a 70 mil?');
  await waitFor(() => { expect(last()).toContain('Con ese precio no te conviene.'); });
  // The account is of the app, in its own words, and it says who wrote the others.
  expect(last()).toContain('No te conviene');
  expect(last()).toContain('Cada pedido te dejaría $ 9.000 antes de publicidad, y conseguir uno cuesta unos $ 24.000.');
  expect(last()).toContain('Las cifras las calculó la app. Las palabras son del asistente, y puede equivocarse.');
  await write('escríbeme un poema');
  await waitFor(() => { expect(last()).toContain('De eso no sé.'); });
  await write('y entonces a cuánto, 90 mil?');
  await waitFor(() => { expect(asked).toHaveLength(3); });
  expect(asked[0]).toEqual({ text: 'y si la vendo a 70 mil?', turns: [], place: '/radar', product: VACUUM.id, locale: 'es', today: '2026-12-23' });
  // What wasn't its subject isn't part of the talk.
  expect(asked[2]?.turns).toEqual([{ asked: 'y si la vendo a 70 mil?', answered: 'Con ese precio no te conviene.' }]);
});

test('a figure is never one of the questions of the app', async () => {
  const { asked } = withAssistant(SPENT);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('cuánto me quedó este mes si gasté 45 mil');
  await waitFor(() => { expect(asked).toHaveLength(1); });
});

test('while it thinks it says so, one at a time, and stopping it gives the words back', async () => {
  const { asked } = withAssistant(new Promise<Reply>(() => undefined));
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('escríbeme un anuncio');
  expect(await screen.findByText('Pensando…')).toBeVisible();
  await write('y otro');
  expect(asked).toHaveLength(1);
  await userEvent.clear(screen.getByLabelText('Tu pregunta'));
  await userEvent.click(button('Detener'));
  expect(screen.getByLabelText('Tu pregunta')).toHaveValue('escríbeme un anuncio');
  expect(screen.getByLabelText('Tu pregunta')).toHaveFocus();
  expect(screen.queryByText('Pensando…')).not.toBeInTheDocument();
});

test('closing the panel doesn’t lose the answer that was on its way', async () => {
  let say: (reply: Reply) => void = () => undefined;
  withAssistant(new Promise<Reply>((resolve) => { say = resolve; }));
  open('/');
  const panel = await ask();
  await panel.findByText(/inteligencia artificial/);
  await write('escríbeme un anuncio');
  await screen.findByText('Pensando…');
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  say(ANSWER);
  await ask();
  await waitFor(() => { expect(last()).toContain('Con ese precio no te conviene.'); });
});

test('words that can’t be trusted are left out, and the figures stay', async () => {
  withAssistant({ ...ANSWER, text: '' });
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('y si la vendo a 70 mil?');
  await waitFor(() => { expect(last()).toContain('No logré explicarlo bien. Esto es lo que dicen tus cuentas:'); });
  expect(last()).toContain('$ 9.000');
  // The panel is about no product, so it says which one this is.
  expect(last()).toContain(VACUUM.name);
});

test('what doesn’t add up can be told, on the page of that product', async () => {
  withAssistant(ANSWER);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('y si la vendo a 70 mil?');
  await userEvent.click(await screen.findByRole('link', { name: 'Esto no me cuadra' }));
  expect(within(await screen.findByRole('dialog', { name: 'Esto no me cuadra' })).getByText('¿Qué está mal?')).toBeVisible();
});

test('another subject has always the same answer, with something it does know', async () => {
  withAssistant({ kind: 'refused' });
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('escríbeme un poema para mi mamá');
  await waitFor(() => { expect(last()).toContain('De eso no sé. Te ayudo con tus productos, tus cuentas y tus ventas. Por ejemplo:'); });
  const examples = within(screen.getByRole('log')).getAllByRole('button').map(({ textContent }) => textContent);
  expect(examples).toEqual(['¿Cuánto me quedó este mes?', '¿Qué hago ahora?']);
});

test('an expense it prepared isn’t in the accounts until the person saves it, and only once', async () => {
  const { server } = withAssistant(SPENT);
  const before = server.entries.length;
  open(`/radar/${VACUUM.id}`);
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer gasté 45 mil en anuncios');
  await waitFor(() => { expect(button('Guardar')).toBeVisible(); });
  expect(last()).toContain('GastoPublicidad');
  expect(last()).toContain('Cuánto$ 45.000');
  expect(last()).toContain('CuándoMartes, 22 de diciembre');
  expect(last()).toContain(`Producto${VACUUM.name}`);
  // 126,000 were spent already.
  expect(last()).toContain('Con esto llevas $ 171.000 de tu límite de $ 210.000.');
  expect(server.entries).toHaveLength(before);
  await userEvent.dblClick(button('Guardar'));
  expect(await screen.findByText('Guardado en tus cuentas.')).toHaveFocus();
  expect(server.entries).toHaveLength(before + 1);
  expect(server.entries.at(-1)).toMatchObject({ type: 'ad_spend', amount_minor: 45_000, day: '2026-12-22', product_id: VACUUM.id });
  // Closing and opening it doesn't offer it again.
  await userEvent.click(button('Cerrar'));
  await ask();
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Verlo' }));
  expect(await screen.findByRole('dialog', { name: 'Publicidad' })).toBeVisible();
});

test('an answer that got lost can be saved again without writing it twice', async () => {
  const { server } = withAssistant(SPENT);
  const before = server.entries.length;
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer gasté 45 mil en anuncios');
  await waitFor(() => { expect(button('Guardar')).toBeVisible(); });
  server.loseAnswer = true;
  await userEvent.click(button('Guardar'));
  expect(await screen.findByRole('alert')).toBeVisible();
  await userEvent.click(button('Guardar'));
  expect(await screen.findByText('Guardado en tus cuentas.')).toBeVisible();
  expect(server.entries).toHaveLength(before + 1);
});

test('something can be changed first, in the usual form', async () => {
  const { server } = withAssistant(SPENT);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer gasté 45 mil en anuncios');
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar algo' }));
  const form = within(await screen.findByRole('dialog', { name: 'Registrar un movimiento' }));
  expect(form.getByRole('radio', { name: 'Publicidad' })).toBeChecked();
  expect(form.getByLabelText('Cuánto')).toHaveValue('45.000');
  expect(form.getByLabelText('Qué día')).toHaveValue('2026-12-22');
  await userEvent.clear(form.getByLabelText('Cuánto'));
  await userEvent.type(form.getByLabelText('Cuánto'), '54.000');
  await userEvent.click(form.getByRole('button', { name: 'Guardar movimiento' }));
  await screen.findByRole('dialog', { name: 'Pregúntale a la app' });
  expect(await screen.findByText('Guardado en tus cuentas.')).toBeVisible();
  expect(server.entries.at(-1)).toMatchObject({ amount_minor: 54_000 });
});

test('it can be left, or gone back to from the form', async () => {
  const { server } = withAssistant(SPENT);
  const before = server.entries.length;
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer gasté 45 mil en anuncios');
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar algo' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Volver sin guardar' }));
  await userEvent.click(await screen.findByRole('button', { name: 'No guardar' }));
  expect(await screen.findByText('No lo guardé.')).toHaveFocus();
  expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  expect(server.entries).toHaveLength(before);
});

const SOLD = { do: 'sale', product: VACUUM.id, units: 2, amount: 239_800, state: 'delivered', placed: '2026-12-18', since: '2026-12-22' } as const;
const sold = (change: Partial<{ product: string; state: 'shipped' | 'delivered'; placed: string | null }> = {}): Reply => ({ kind: 'answer', text: '¿La guardo así?', facts: [], draft: { ...SOLD, ...change } });
const tellSale = async (reply: Reply, change = 'Cambiar algo') => {
  const { server } = withAssistant(reply);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer entregaron 2 aspiradoras de 119.900');
  await screen.findByRole('button', { name: change });
  return { server, before: server.orders.length };
};

test('a sale it prepared is an order only when the person saves it, and only once', async () => {
  const { server, before } = await tellSale(sold());
  for (const row of [`Qué vendiste${VACUUM.name}`, 'Cuántas unidades2', 'Cuánto paga el cliente$ 239.800', '¿Cómo va?Ya llegó', 'Qué día lo pidieronViernes, 18 de diciembre', 'Qué día llegóMartes, 22 de diciembre']) expect(last()).toContain(row);
  expect(server.orders).toHaveLength(before);
  await userEvent.dblClick(button('Guardar'));
  expect(await screen.findByText('Guardada en tus pedidos.')).toHaveFocus();
  expect(server.orders).toHaveLength(before + 1);
  expect(server.orders.at(-1)).toMatchObject({ product_id: VACUUM.id, units: 2, amount_minor: 239_800, placed_on: '2026-12-18', state: 'delivered', delivered_on: '2026-12-22' });
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Verlo' }));
  expect(await screen.findByRole('dialog', { name: VACUUM.name })).toBeVisible();
});

test('when the answer arrives it is brought into view, with its buttons, without taking the focus from the box', async () => {
  let arrives: (reply: Reply) => void = () => undefined;
  withAssistant(new Promise<Reply>((resolve) => { arrives = resolve; }));
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('ayer entregaron 2 aspiradoras de 119.900');
  await screen.findByRole('button', { name: 'Detener' });
  const shown = vi.spyOn(Element.prototype, 'scrollIntoView');
  await userEvent.click(screen.getByLabelText('Tu pregunta'));
  arrives(sold());
  await screen.findByRole('button', { name: 'Cambiar algo' });
  expect(shown).toHaveBeenCalledOnce();
  expect(screen.getByLabelText('Tu pregunta')).toHaveFocus();
});

test('one still on its way says that it isn’t income yet', async () => {
  await tellSale({ kind: 'answer', text: '', facts: [], draft: { ...SOLD, state: 'shipped' } });
  expect(last()).toContain('Contará como venta cuando llegue.');
});

test('without the day it was ordered it can’t be saved from the card: the form asks for it', async () => {
  const { server, before } = await tellSale(sold({ placed: null }), 'Completarla');
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  expect(last()).toContain('Falta el día en que lo pidieron.');
  await userEvent.click(button('Completarla'));
  const form = within(await screen.findByRole('dialog', { name: 'Registrar un movimiento' }));
  expect(form.getByLabelText('Cuánto paga el cliente')).toHaveValue('239.800');
  expect(form.getByLabelText('Cuánto paga el cliente')).toHaveFocus();
  expect(form.getByLabelText('Cuántas unidades')).toHaveValue('2');
  expect(form.getByRole('radio', { name: 'Ya llegó' })).toBeChecked();
  expect(form.getByLabelText('Qué día llegó')).toHaveValue('2026-12-22');
  expect(form.getByLabelText('Qué día lo pidieron')).toHaveValue('');
  await userEvent.type(form.getByLabelText('Qué día lo pidieron'), '2026-12-19');
  await userEvent.click(form.getByRole('button', { name: 'Guardar venta' }));
  expect(await screen.findByText('Guardada en tus pedidos.')).toBeVisible();
  expect(server.orders).toHaveLength(before + 1);
  expect(server.orders.at(-1)).toMatchObject({ placed_on: '2026-12-19', delivered_on: '2026-12-22', product_id: VACUUM.id });
});

test('for one already sent too, the form leaves the day it was ordered empty', async () => {
  const { server, before } = await tellSale(sold({ state: 'shipped', placed: null }), 'Completarla');
  await userEvent.click(button('Completarla'));
  expect(await screen.findByLabelText('Qué día lo pidieron')).toHaveValue('');
  await userEvent.click(button('Guardar venta'));
  expect(screen.getByLabelText('Qué día lo pidieron')).toHaveFocus();
  expect(server.orders).toHaveLength(before);
});

test('a day of another year says which one', async () => {
  await tellSale(sold({ placed: '2025-12-28' }));
  expect(last()).toContain('Domingo, 28 de diciembre de 2025');
});

test('of a product this device doesn’t know, the card says so and doesn’t save it: the form asks which one', async () => {
  const { server, before } = await tellSale(sold({ product: '99999999-9999-4999-8999-999999999999' }), 'Completarla');
  expect(last()).toContain('Ese producto no está en la lista de este dispositivo.');
  expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
  await userEvent.click(button('Completarla'));
  await userEvent.click(await screen.findByRole('button', { name: 'Guardar venta' }));
  expect(screen.getByLabelText('Qué vendiste')).toHaveFocus();
  expect(server.orders).toHaveLength(before);
});

test('saved again after losing the answer, what happened to the order since stays', async () => {
  const { server } = await tellSale(sold({ state: 'shipped' }));
  server.loseAnswer = true;
  await userEvent.click(button('Guardar'));
  expect(await screen.findByRole('alert')).toBeVisible();
  // Meanwhile it arrived, and was said somewhere else.
  const order = server.orders.at(-1);
  Object.assign(order ?? {}, { state: 'delivered', delivered_on: '2026-12-23' });
  await userEvent.click(button('Guardar'));
  expect(await screen.findByText('Guardada en tus pedidos.')).toHaveFocus();
  expect(server.orders.at(-1)).toMatchObject({ id: order?.id, state: 'delivered', delivered_on: '2026-12-23' });
});

test('saved from the form after the answer of the card was lost, it is still one order', async () => {
  const { server, before } = await tellSale(sold());
  server.loseAnswer = true;
  await userEvent.click(button('Guardar'));
  expect(await screen.findByRole('alert')).toBeVisible();
  await userEvent.click(button('Cambiar algo'));
  await userEvent.click(await screen.findByRole('button', { name: 'Guardar venta' }));
  expect(await screen.findByText('Guardada en tus pedidos.')).toBeVisible();
  expect(server.orders).toHaveLength(before + 1);
});

test.each([
  [{ do: 'open', page: 'test', product: VACUUM.id }, 'Ir a la prueba', 'Empezar una prueba'],
  [{ do: 'open', page: 'budget', product: null }, 'Cambiar tu presupuesto', 'Cambiar presupuesto'],
] as const)('a page it proposes is only a way there: %j', async (draft, name, title) => {
  const { server } = withAssistant({ kind: 'answer', text: 'Puedes hacerlo aquí.', facts: [], draft });
  server.tests = [];
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('llévame ahí por favor');
  await userEvent.click(await screen.findByRole('link', { name }));
  expect(await screen.findByRole('dialog', { name: title })).toBeVisible();
  expect(server.tests).toEqual([]);
});

test('with no messages left it says until when, before writing, and the free questions stay', async () => {
  const { server, asked } = withAssistant();
  Object.assign(server.assistant, { used: 100, again_on: '2027-01-01' });
  open('/');
  const panel = await ask();
  expect(await panel.findByText('Ya usaste tus 100 mensajes de diciembre.')).toBeVisible();
  expect(panel.getByText('Vuelves a tener 100 el 1 de enero. Mientras tanto, estas no gastan:')).toBeVisible();
  expect(button('¿Qué hago ahora?')).toBeVisible();
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(last()).toContain('Ya usaste tus 100 mensajes de diciembre.'); });
  expect(asked).toEqual([]);
});

test('who used their part of the money is told so, and not that they ran out of messages', async () => {
  const { server, asked } = withAssistant();
  Object.assign(server.assistant, { used: 40, again_on: '2027-01-01' });
  open('/');
  const panel = await ask();
  expect(await panel.findByText('El asistente llegó a lo máximo que puede gastar este mes.')).toBeVisible();
  expect(panel.getByText('Vuelve el 1 de enero. Mientras tanto, estas no gastan:')).toBeVisible();
  expect(asked).toEqual([]);
});

test('a limit of yesterday doesn’t stop anyone today', async () => {
  const { server, asked } = withAssistant(ANSWER);
  Object.assign(server.assistant, { used: 100, again_on: '2026-12-23' });
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(asked).toHaveLength(1); });
});

test.each([
  ['month', 'Ya usaste tus 100 mensajes de diciembre.'], ['today', 'Por hoy ya no puedes escribirle al asistente.'],
  ['cap', 'El asistente llegó a lo máximo que puede gastar este mes.'], ['off', 'El asistente está apagado.'], ['failed', 'Esta vez no pude responder. No gastó ningún mensaje.'],
] as const)('when it can’t answer (%s) it says why, and what can be asked', async (why, said) => {
  withAssistant({ kind: 'unavailable', why });
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(last()).toContain(said); });
  expect(within(screen.getByRole('log')).getByRole('button', { name: '¿Qué hago ahora?' })).toBeVisible();
});

test('after a failure it can be asked again without writing it again', async () => {
  const { asked } = withAssistant({ kind: 'unavailable', why: 'failed' }, ANSWER);
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  await write('escríbeme un anuncio');
  await userEvent.click(await screen.findByRole('button', { name: 'Intentar otra vez' }));
  await waitFor(() => { expect(last()).toContain('Con ese precio no te conviene.'); });
  expect(asked.map(({ text }) => text)).toEqual(['escríbeme un anuncio', 'escríbeme un anuncio']);
  expect(screen.getAllByRole('heading', { name: 'escríbeme un anuncio' })).toHaveLength(1);
});

test('with no connection it says so, and the app still answers', async () => {
  const { server, asked } = withAssistant();
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  server.online = false;
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(last()).toContain('Sin conexión, el asistente no puede responder.'); });
  await userEvent.click(within(screen.getByRole('log')).getByRole('button', { name: '¿Qué hago ahora?' }));
  expect(last()).toContain('¿Qué hago ahora?');
  expect(asked).toEqual([]);
  vi.restoreAllMocks();
});

test('an answer that never came is not said to be free', async () => {
  const { server } = withAssistant();
  open('/');
  await (await ask()).findByText(/inteligencia artificial/);
  server.assist = () => Promise.reject(new TypeError('Failed to fetch'));
  await write('escríbeme un anuncio');
  await waitFor(() => { expect(last()).toContain('No llegó la respuesta.'); });
  expect(last()).not.toContain('No gastó');
});

test('signing out leaves nothing of the talk', async () => {
  withAssistant(ANSWER);
  open('/more');
  const panel = await ask();
  await panel.findByText(/inteligencia artificial/);
  await write('y si la vendo a 70 mil?');
  await waitFor(() => { expect(last()).toContain('Con ese precio no te conviene.'); });
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  await screen.findByLabelText(/correo/i);
  expect(document.body.textContent).not.toContain('70 mil');
  expect(JSON.stringify(Object.entries(localStorage))).not.toContain('70 mil');
});
