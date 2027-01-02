import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, entryRow, fakeServer, seenRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

type Check = Parameters<typeof checkRow>[0];
const ANSWERED: Check = { q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'no', q_permit: 'no', q_brand: 'no' };
const COSTS: Check = { price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 70 };

/** A budget for three tests, and nothing in the radar. */
function home() {
  const server = fakeServer({ ...profile, monthly_test_budget: 690_000, max_loss_per_test: 210_000 });
  /** Adds a product that was looked at everywhere, unless it says otherwise. */
  const add = (id: string, name: string, check: Check = {}, looks: { offers?: number; rank?: 'best' | 'listed'; seen?: boolean } = {}) => {
    server.products.push({ id, name });
    server.checks.push(checkRow({ product_id: id, name_there: name, ...check }));
    if (looks.seen === false) return;
    server.seen.push(...[
      { source: 'trends_origin', country: 'US', trend: 'up' }, { source: 'trends_here', country: 'CO', trend: 'same' }, { source: 'amazon', country: 'US', rank: looks.rank ?? 'best' },
      { source: 'tiktok', country: 'US', found: true }, { source: 'offers_here', country: 'CO', offers: looks.offers ?? 14, low: 79_900, high: 149_900 }, { source: 'ads_here', country: 'CO', ads: 5 },
    ].map((row) => seenRow({ product_id: id, day: '2026-12-22', ...row })));
  };
  return Object.assign(server, { add });
}
/** Every kind of answer, added in no order. */
function several() {
  const server = home();
  server.add('new', 'Rodillo quitapelos', {}, { seen: false });
  server.add('permit', 'Corrector de postura', { ...ANSWERED, q_permit: 'yes', q_parts: 'yes' }, { offers: 26 });
  server.add('test', 'Aspiradora para carro', { ...ANSWERED, ...COSTS });
  server.add('cost', 'Licuadora portátil', { ...ANSWERED, ...COSTS, cost: null, q_parts: 'yes' });
  server.add('unwanted', 'Crema para la cara', { ...ANSWERED, niche: 'beauty' });
  server.profile.niches_never = ['beauty'];
  return server;
}

const list = async () => (await card('Tus productos')).getAllByRole('listitem');
const row = async (name: string) => {
  const item = (await list()).find((one) => within(one).queryByRole('heading', { name }) !== null);
  if (item === undefined) throw new Error(`${name} is not on the list`);
  return { ...within(item), text: () => plain(item.textContent) };
};
const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };

test('the first time it asks for a product, says what the answers mean, and where to get ideas', async () => {
  home();
  open('/radar');
  expect(await screen.findByRole('heading', { name: '¿Qué te gustaría vender?' })).toBeVisible();
  expect((await card('Al final te decimos una de estas')).getAllByRole('listitem').map((item) => plain(item.textContent)?.split(/(?=Hay|Pinta|Todavía|Perderías|No sabemos)/)[0])).toEqual(['Pruébalo', 'Promete', 'Espera', 'Descártalo', 'Faltan datos']);
  const ideas = await card(/¿Sin ideas\?/);
  expect(ideas.getAllByRole('link').flatMap((link) => (link.getAttribute('target') === '_blank' ? new URL(link.getAttribute('href') ?? '').hostname : []))).toEqual(['ads.tiktok.com', 'www.amazon.com', 'trends.google.com', 'tendencias.mercadolibre.com.co']);
  expect(screen.queryByRole('heading', { name: 'Tus productos' })).not.toBeInTheDocument();
});

test('the best scores come first, then those with no answer, and the discarded ones at the end. With the same score, the closest to being tested', async () => {
  several();
  open('/radar');
  await card('Tus productos');
  expect((await list()).map((item) => within(item).getByRole('heading').textContent)).toEqual(['Aspiradora para carro', 'Licuadora portátil', 'Corrector de postura', 'Rodillo quitapelos', 'Crema para la cara']);
});

test('each product says what happens there, here, how solid it is and what comes next', async () => {
  several();
  open('/radar');
  const best = await row('Aspiradora para carro');
  expect(best.text()).toContain('Pruébalo');
  expect(best.text()).toContain('de 100');
  expect(best.text()).toContain('Estados UnidosLas búsquedas suben. Está entre lo más vendido de Amazon. Hay videos que lo venden en TikTok.');
  expect(best.text()).toContain('Tu paísLas búsquedas siguen igual. 14 ofertas, entre $ 79.900 y $ 149.900.');
  expect(best.text()).toContain('Datos fuertes');
  expect(best.getByRole('link', { name: 'Preparar los anuncios: Aspiradora para carro' })).toHaveAttribute('href', '/radar/test/ads');
  expect((await row('Licuadora portátil')).getByRole('link', { name: 'Pedir el costo: Licuadora portátil' })).toHaveAttribute('href', '/radar/cost?open=message');
  expect((await row('Corrector de postura')).getByRole('link', { name: 'Averiguar el permiso: Corrector de postura' })).toHaveAttribute('href', '/radar/permit');

  const fresh = await row('Rodillo quitapelos');
  expect(fresh.getByRole('link', { name: 'Empezar la revisión: Rodillo quitapelos' })).toBeVisible();
  expect(fresh.text()).toContain('Nada visto en los últimos 14 días.');
  expect(fresh.text()).not.toContain('de 100');
});

test('with little budget only the best ones with strong data are marked', async () => {
  const server = several();
  server.entries = [entryRow({ type: 'ad_spend', day: '2026-12-10', amount_minor: 300_000, main_minor: 300_000 })];
  open('/radar');
  expect((await card('Tus productos')).text()).toContain('Este mes te alcanza para 1 prueba.');
  expect((await row('Aspiradora para carro')).text()).toContain('Para ti ahora');
  expect(screen.getAllByText('Para ti ahora')).toHaveLength(1);
});

test('when no test fits it says how much is left and when it starts again', async () => {
  const server = several();
  server.entries = [entryRow({ type: 'ad_spend', day: '2026-12-10', amount_minor: 580_000, main_minor: 580_000 })];
  open('/radar');
  const text = (await card('Tus productos')).text();
  expect(text).toContain('Este mes no alcanza para otra prueba: te quedan $ 110.000, y cada una puede perder hasta $ 210.000.');
  expect(text).toContain('Empieza de nuevo el 1 de enero');
  expect(screen.queryByText('Para ti ahora')).not.toBeInTheDocument();
});

test('without a budget nothing is marked, and it asks for one', async () => {
  const server = several();
  Object.assign(server.profile, { monthly_test_budget: null, max_loss_per_test: null });
  open('/radar');
  expect((await card('Tus productos')).getByRole('link', { name: 'Poner presupuesto' })).toHaveAttribute('href', '/more?open=budget');
  expect(screen.queryByText('Para ti ahora')).not.toBeInTheDocument();
});

test('a product that is not for the person goes away with its reason, and can come back', async () => {
  const server = several();
  open('/radar/permit');
  await userEvent.click(await screen.findByRole('link', { name: 'No me interesa' }));
  const panel = within(await screen.findByRole('dialog', { name: '¿Por qué no te interesa?' }));
  await userEvent.click(panel.getByRole('button', { name: 'Pasarlo a Descartados' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Elige una razón.');
  await userEvent.click(panel.getByRole('radio', { name: 'Hay mucha competencia' }));
  await userEvent.click(panel.getByRole('button', { name: 'Pasarlo a Descartados' }));

  await card('Tus productos');
  expect(screen.queryByRole('heading', { name: 'Corrector de postura' })).not.toBeInTheDocument();
  expect(server.checks.find(({ product_id }) => product_id === 'permit')).toMatchObject({ dismissed_on: '2026-12-23', dismissed_why: 'many' });
  expect(server.profile.niches_never).toEqual(['beauty']);

  await userEvent.click(screen.getByRole('link', { name: 'Descartados (1)' }));
  expect(plain((await card('Descartados')).text())).toContain('Corrector de posturaLo descartaste el 23 dic: Hay mucha competencia');
  await press('Traer de vuelta: Corrector de postura');
  await waitFor(() => { expect(screen.queryByText(/Hay mucha competencia/)).not.toBeInTheDocument(); });
  expect(server.checks.find(({ product_id }) => product_id === 'permit')).toMatchObject({ dismissed_on: null, dismissed_why: null });
  await userEvent.click(screen.getByRole('link', { name: 'Tus productos (5)' }));
  expect(await row('Corrector de postura')).toBeDefined();
});

test('not wanting to sell a kind is remembered for the next ones', async () => {
  const server = several();
  server.profile.niches_liked = ['fitness', 'pets'];
  Object.assign(server.checks.find(({ product_id }) => product_id === 'permit') ?? {}, { niche: 'fitness' });
  open('/radar/permit?open=dismiss');
  const panel = within(await screen.findByRole('dialog', { name: '¿Por qué no te interesa?' }));
  await userEvent.click(panel.getByRole('radio', { name: 'No quiero vender este tipo de producto' }));
  expect(panel.getByText(/Agregamos Ejercicio a lo que nunca quieres vender/)).toBeVisible();
  await userEvent.click(panel.getByRole('button', { name: 'Pasarlo a Descartados' }));
  await card('Tus productos');
  expect(server.profile).toMatchObject({ niches_never: ['beauty', 'fitness'], niches_liked: ['pets'] });
  expect(server.checks.find(({ product_id }) => product_id === 'permit')).toMatchObject({ dismissed_why: 'kind' });
});

test('one already dismissed says so on its page', async () => {
  const server = home();
  server.add('p', 'Lámpara de luna', { ...ANSWERED, dismissed_on: '2026-12-20', dismissed_why: 'supplier' });
  open('/radar/p');
  expect(await screen.findByText('Lo descartaste el 20 dic: No consigo proveedor')).toBeVisible();
  await press('Traer de vuelta');
  await waitFor(() => { expect(server.checks).toMatchObject([{ dismissed_on: null }]); });
  expect(screen.queryByText(/Lo descartaste/)).not.toBeInTheDocument();
});

test('with every product dismissed, the list says so instead of being empty', async () => {
  const server = home();
  server.add('p', 'Lámpara de luna', { dismissed_on: '2026-12-20', dismissed_why: 'other' });
  open('/radar');
  expect((await card('Tus productos')).text()).toContain('Descartaste todos.');
});

const names = async () => (await list()).map((item) => within(item).getByRole('heading').textContent);

test('with several products the list can be shorter, by kind, by price and by how solid the data is', async () => {
  const server = several();
  server.entries = [entryRow({ type: 'ad_spend', day: '2026-12-10', amount_minor: 300_000, main_minor: 300_000 })];
  Object.assign(server.checks.find(({ product_id }) => product_id === 'cost') ?? {}, { niche: 'kitchen' });
  const router = open('/radar');
  const kind = await screen.findByLabelText('Tipo de producto');
  expect(within(kind).getAllByRole('option').map(({ textContent }) => textContent)).toEqual(['Todos', 'Cocina', 'Belleza', 'Mascotas']);
  expect(within(screen.getByLabelText('Precio')).getAllByRole('option').map(({ textContent }) => plain(textContent))).toEqual(['Todos', 'Menos de $ 50.000', 'De $ 50.000 a $ 100.000', 'Más de $ 100.000', 'Sin precio']);
  await userEvent.selectOptions(screen.getByLabelText('Precio'), 'high');
  expect(await names()).toEqual(['Aspiradora para carro', 'Licuadora portátil']);
  expect(screen.getByText('Ves 2 de 5.')).toBeVisible();

  expect(router.state.location.search).toBe('?price=high');
  await userEvent.click(screen.getByRole('button', { name: 'Quitar los filtros' }));
  expect(await names()).toHaveLength(5);
  expect(screen.getByRole('heading', { name: 'Tus productos' })).toHaveFocus();

  // There is money for one test, and the best for it is the best of all, not of the ones in sight.
  expect(screen.getAllByText('Para ti ahora')).toHaveLength(1);
  await userEvent.selectOptions(kind, 'Cocina');
  expect(await names()).toEqual(['Licuadora portátil']);
  expect(screen.queryByText('Para ti ahora')).not.toBeInTheDocument();
  await userEvent.selectOptions(kind, 'Todos');
  await userEvent.selectOptions(screen.getByLabelText('Datos'), 'Pocos datos');
  expect(await names()).toEqual(['Rodillo quitapelos']);
  await userEvent.selectOptions(screen.getByLabelText('Precio'), 'middle');
  expect(await screen.findByText('Ninguno de los 5 es así.')).toBeVisible();
  await userEvent.selectOptions(screen.getByLabelText('Precio'), 'Sin precio');
  expect(await names()).toEqual(['Rodillo quitapelos']);
});

test('what was chosen stays while another product is added, and a word that means nothing in the address filters nothing', async () => {
  several();
  const router = open('/radar?price=high&data=foo');
  expect(await names()).toHaveLength(2);
  await userEvent.click(screen.getByRole('link', { name: 'Revisar un producto' }));
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cerrar' }));
  expect(router.state.location.search).toBe('?price=high');
});

test('with few products there is nothing to filter', async () => {
  const server = several();
  server.checks.pop();
  open('/radar');
  await card('Tus productos');
  expect(screen.queryByLabelText('Precio')).not.toBeInTheDocument();
});

test('another product is one step away from the list', async () => {
  const server = several();
  const router = open('/radar');
  await userEvent.click(await screen.findByRole('link', { name: 'Revisar un producto' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Revisar un producto' }));
  await userEvent.type(panel.getByLabelText('Nombre del producto'), 'Lámpara de luna');
  await userEvent.selectOptions(panel.getByLabelText('Comparar con'), 'México');
  await userEvent.selectOptions(panel.getByLabelText('Tipo de producto'), 'Hogar');
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la revisión' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Lámpara de luna' })).toBeVisible();
  expect(server.checks).toHaveLength(6);
  expect(router.state.location.search).toBe('');
});
