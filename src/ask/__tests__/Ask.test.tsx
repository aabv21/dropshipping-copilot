import { onlineManager } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BRUSH, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, fakeServer } from '../../test/server.ts';
import { running, withVacuum } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ask = async () => {
  await userEvent.click(await screen.findByRole('link', { name: 'Preguntar' }));
  return within(await screen.findByRole('dialog', { name: 'Pregúntale a la app' }));
};
const write = async (text: string) => {
  await userEvent.type(screen.getByLabelText('Tu pregunta'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Preguntar' }));
};
const offered = () => within(screen.getByRole('dialog')).queryAllByRole('button').map(({ textContent }) => textContent).filter((text) => text.includes('?'));
/** What was asked last, with its answer. */
const last = () => plain(within(screen.getByRole('log')).getAllByRole('listitem').filter((item) => item.parentElement?.className === 'talk').at(-1)?.textContent);

test('from any screen it opens over what was there, and closing it leaves everything as it was', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  const router = open('/ledger?month=2026-11');
  const panel = await ask();
  expect(panel.getByText('Responde con lo que tienes en tus cuentas.')).toBeVisible();
  expect(offered()).toEqual(['¿Cuánto me quedó este mes?', '¿Qué hago ahora?', '¿Cómo van mis pruebas?', '¿Para cuántas pruebas me alcanza?', '¿Qué producto me deja más?', '¿Cómo se usa la app?']);
  // The back button of a phone closes it, so it is part of the address.
  expect(router.state.location.search).toBe('?month=2026-11&ask=1');
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(router.state.location.search).toBe('?month=2026-11');
});

test('the answer is the figure of Home, read out, and the focus goes to it', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/');
  const home = (await card(/te quedaron/)).text() ?? '';
  const panel = await ask();
  await userEvent.click(panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }));
  await waitFor(() => { expect(last()).toContain('Sale de 20 entregas y 5 gastos de diciembre.'); });
  const figure = /\$ [\d.]+/.exec(last() ?? '')?.[0] ?? 'none';
  expect(home).toContain(figure);
  expect(screen.getByRole('heading', { name: '¿Cuánto me quedó este mes?' })).toHaveFocus();
  expect(offered()).not.toContain('¿Cuánto me quedó este mes?');
});

test('what waits for an answer is there, with the way to it', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  const router = open('/');
  await userEvent.click((await ask()).getByRole('button', { name: '¿Qué hago ahora?' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Ver los pedidos' }));
  expect(router.state.location.pathname).toBe('/ledger/orders');
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  // What was asked is still there on coming back to it.
  await ask();
  await waitFor(() => { expect(last()).toContain('Confirma 4 pedidos'); });
});

test('inside a product it asks about that product', async () => {
  withVacuum({ price: 89_900, cost: 38_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 75 });
  open('/radar/p-vacuum');
  const panel = await ask();
  await panel.findByRole('button', { name: '¿Por qué dice «Espera»?' });
  expect(offered()).toEqual(['¿Por qué dice «Espera»?', '¿Qué tendría que cambiar?', '¿Cuánto puedo pagar por cada pedido?', '¿Qué es lo que más cuesta?']);
  await userEvent.click(panel.getByRole('button', { name: '¿Qué tendría que cambiar?' }));
  expect(last()).toContain('$ 20.500hoy $ 38.000');
  expect(last()).toContain('$ 126.900hoy $ 89.900');
  await userEvent.click(panel.getByRole('button', { name: '¿Por qué dice «Espera»?' }));
  // The words of the screen itself, and the account behind them.
  expect(last()).toContain('La gente lo quiere, pero con las cuentas de hoy no te queda lo suficiente.');
  expect(last()).toContain('Cada pedido te deja $ 19.475 antes de publicidad, y conseguir uno cuesta unos $ 22.475. Buscamos que te quede al menos el 15% de cada venta.');
});

test('a product whose numbers already work is not asked what to change', async () => {
  withVacuum();
  open('/radar/p-vacuum');
  await (await ask()).findByRole('button', { name: '¿Por qué dice «Pruébalo»?' });
  expect(offered()).not.toContain('¿Qué tendría que cambiar?');
});

test('while it is being tested, it asks about the test', async () => {
  running();
  open('/radar/p-vacuum');
  const panel = await ask();
  await userEvent.click(await panel.findByRole('button', { name: '¿Cuánto me queda de mi límite?' }));
  expect(last()).toContain('$ 84.000Llevas $ 126.000 de $ 210.000.');
  expect(offered()).toEqual(['¿Cómo va esta prueba?', '¿Cuándo debo parar?']);
});

test('a question asked about one product says so when seen from another place', async () => {
  running();
  const router = open('/radar/p-vacuum');
  await userEvent.click(await (await ask()).findByRole('button', { name: '¿Cuándo debo parar?' }));
  expect(last()).not.toContain('Aspiradora');
  await act(() => router.navigate('/'));
  await ask();
  await waitFor(() => { expect(last()).toContain('¿Cuándo debo parar?Aspiradora portátil para carro'); });
});

test('a question in other words finds its answer, and the focus stays where it was written', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/');
  await ask();
  await userEvent.type(screen.getByLabelText('Tu pregunta'), 'cuanto gane{Enter}');
  await waitFor(() => { expect(last()).toMatch(/^¿Cuánto me quedó este mes\?.*Sale de 20 entregas/); });
  expect(screen.getByLabelText('Tu pregunta')).toHaveFocus();
  expect(screen.getByLabelText('Tu pregunta')).toHaveValue('');
});

test('what it does not know, it says, with the ones that look like it', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/');
  await ask();
  await write('cuanto me cuesta traer un pedido');
  expect(last()).toBe('cuanto me cuesta traer un pedidoEsa todavía no la sé responder. ¿Es una de estas?¿Cuánto gasto en publicidad por cada pedido?¿Cuánto gasto en envíos?');
  await userEvent.click(screen.getByRole('button', { name: '¿Cuánto gasto en envíos?' }));
  await waitFor(() => { expect(last()).toMatch(/^¿Cuánto gasto en envíos\?\$ 11\.727/); });

  await write('escríbeme un poema');
  expect(last()).toMatch(/^escríbeme un poemaEsa todavía no la sé responder\. Estas sí:¿Cuánto me quedó este mes\?/);
});

test('what was sold is said for each time, with where to see the orders', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/');
  await ask();
  await write('cuánto vendí ayer');
  await waitFor(() => { expect(last()).toMatch(/^¿Cuánto vendí\?Hoy.*Ayer.*Últimos 7 días.*Este mes/); });
  expect(last()).toContain('Son los pedidos que te hicieron, sin los cancelados. Lo que te queda es otra cuenta.');
  expect(screen.getByRole('link', { name: 'Ver los pedidos' })).toHaveAttribute('href', '/ledger/orders');
});

test('a product is found by its name from any screen', async () => {
  running();
  open('/');
  await ask();
  await write('cómo va la aspiradora');
  await waitFor(() => { expect(last()).toMatch(/^¿Cómo va esta prueba\?Aspiradora portátil para carro.*\$ 126\.000/); });

  // Only its name: what can be asked about it, and the answer is about it.
  await write('aspiradora');
  expect(last()).toMatch(/^aspiradoraEsa todavía no la sé responder\. ¿Es una de estas\?¿Cómo va esta prueba\?¿Cuándo debo parar\?/);
  await userEvent.click(within(screen.getByRole('log')).getByRole('button', { name: '¿Cuándo debo parar?' }));
  await waitFor(() => { expect(last()).toMatch(/^¿Cuándo debo parar\?Aspiradora portátil para carro/); });
});

test('inside a product, naming another one asks about that other', async () => {
  const server = running();
  server.products.push(BRUSH);
  server.checks.push(checkRow({ product_id: BRUSH.id, price: 89_900, cost: 38_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 75 }));
  open(`/radar/${BRUSH.id}`);
  await (await ask()).findByRole('button', { name: /^¿Por qué dice/ });
  await write('cuándo debo parar la aspiradora');
  await waitFor(() => { expect(last()).toMatch(/^¿Cuándo debo parar\?Aspiradora portátil para carro/); });
  // With no name it is the one that is open.
  await write('qué tendría que cambiar');
  await waitFor(() => { expect(last()).toMatch(/^¿Qué tendría que cambiar\?(?!Aspiradora)/); });
  expect(last()).toContain('hoy $ 38.000');
  // A test it doesn't have is said, instead of answering with something else.
  await write('cómo va el cepillo');
  await waitFor(() => { expect(last()).toContain('Este producto no tiene una prueba en marcha.'); });
});

test('what is offered for the product that is open is about it, also under something asked in another', async () => {
  const server = running();
  server.products.push(BRUSH);
  server.checks.push(checkRow({ product_id: BRUSH.id, price: 89_900, cost: 38_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 75 }));
  const router = open('/radar/p-vacuum');
  await (await ask()).findByRole('button', { name: '¿Cuándo debo parar?' });
  await write('escríbeme un poema');
  await act(() => router.navigate(`/radar/${BRUSH.id}`));
  await ask();
  await userEvent.click(await screen.findByRole('button', { name: '¿Qué tendría que cambiar?' }));
  await waitFor(() => { expect(last()).toMatch(/^¿Qué tendría que cambiar\?(?!Aspiradora).*hoy \$ 38\.000/); });
});

test('what is asked of one product is never answered with the figure of them all', async () => {
  running();
  open('/');
  await ask();
  await write('cuánto gané con la aspiradora');
  expect(last()).toBe('cuánto gané con la aspiradoraEsa todavía no la sé responder. ¿Es una de estas?¿Cuánto me quedó este mes?');
});

test('an empty question asks nothing', async () => {
  fakeServer(profile);
  open('/');
  await ask();
  await write('   ');
  expect(within(screen.getByRole('log')).queryAllByRole('listitem')).toHaveLength(0);
});

test('with no connection it answers from what this device already read, and says so', async () => {
  const server = Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/');
  await card(/te quedaron/);
  server.online = false;
  act(() => { onlineManager.setOnline(false); });
  const panel = await ask();
  await userEvent.click(panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }));
  expect(last()).toContain('Sale de 20 entregas');
  expect(panel.getByRole('status')).toHaveTextContent('Sin conexión');
});

test('what this device never read it does not make up', async () => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  open('/privacy');
  await screen.findByRole('link', { name: /por confirmar/ });
  act(() => { onlineManager.setOnline(false); });
  const panel = await ask();
  await userEvent.click(panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }));
  expect(last()).toBe('¿Cuánto me quedó este mes?Para responder me falta leer tus datos.');
  // This one comes from nothing.
  await userEvent.click(panel.getByRole('button', { name: '¿Cómo se usa la app?' }));
  expect(last()).toContain('Revisar un producto');
});

test('there is nothing to ask before the first steps are done, or before signing in', async () => {
  fakeServer({ ...profile, onboarding_completed_at: null });
  open('/');
  await screen.findByRole('heading', { level: 1 });
  expect(screen.queryByRole('link', { name: 'Preguntar' })).not.toBeInTheDocument();
});
