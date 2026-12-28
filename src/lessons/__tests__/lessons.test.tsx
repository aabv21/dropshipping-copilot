import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, entryRow, fakeServer, lessonRow, testRow } from '../../test/server.ts';
import { withVacuum } from '../../test/vacuum.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const follow = async (name: string) => { await userEvent.click(await screen.findByRole('link', { name })); };
const pick = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('radio', { name })); };
const sheet = async () => {
  const dialog = await screen.findByRole('dialog');
  return { ...within(dialog), text: () => plain(dialog.textContent) };
};

/** Says that the app is wrong about the vacuum. */
async function correct(about: string, note = '') {
  open('/radar/p-vacuum');
  await follow('Esto no me cuadra');
  const wrong = await sheet();
  await pick(about);
  if (note !== '') await userEvent.type(wrong.getByLabelText('¿Qué debería saber? (opcional)'), note);
  await press('Guardar');
  await wrong.findByText(/Quedó guardado/);
  return wrong;
}

const PANS = [['p-1', 'Rallador eléctrico', 92_900, 74_000], ['p-2', 'Picador de verduras', 94_900, 61_000], ['p-3', 'Olla arrocera pequeña', 119_900, 112_000]] as const;
/** Three kitchen products that lost, and why the person thinks so. */
function threeLost(reasons: readonly (string | null)[] = ['price', 'price', 'price'], change: Parameters<typeof checkRow>[0] = {}) {
  const server = withVacuum({ niche: 'kitchen', q_price: 'no', price: 99_900, ...change });
  for (const [index, [id, name, price, ads]] of PANS.entries()) {
    server.products.push({ id, name });
    server.checks.push(checkRow({ product_id: id, niche: 'kitchen', price }));
    server.tests.push(testRow({ id: `t-${id}`, product_id: id, loss_limit: 100_000, started_on: '2026-12-01', stopped_on: `2026-12-0${String(5 + index)}`, reason: reasons[index] ?? null, price }));
    server.entries.push(entryRow({ product_id: id, amount_minor: ads, day: '2026-12-02' }));
  }
  return server;
}
const DEAR = { niche: 'kitchen', price_from: 92_900, points: -10, kind: 'rule', source: 'results', reason: 'price', text: 'Lo de cocina caro no se me vende.' } as const;

test('after "this is not right" it asks whether to learn it, and learns nothing without a tap', async () => {
  const server = withVacuum();
  const wrong = await correct('Aquí no se vende', 'Aquí la mayoría lava el carro en un lavadero.');
  expect(await wrong.findByText('¿Quieres que la app aprenda esto?')).toBeInTheDocument();
  expect(wrong.text()).toContain('Los productos de carro se venden menos aquí de lo que parece.«Aquí la mayoría lava el carro en un lavadero.»');
  expect(wrong.text()).toContain('Otra forma de hacerloEl próximo de carro, pruébalo con la mitad de tu límite: $ 105.000.');
  expect(wrong.getByRole('radio', { name: /Recordármelo/ })).toBeChecked();
  expect(server.lessons).toEqual([]);

  server.loseAnswer = true;
  await press('Que lo aprenda');
  expect(await wrong.findByRole('alert')).toHaveTextContent('No llegó la respuesta');
  await press('Que lo aprenda');
  expect(await wrong.findByText(/^Aprendido/)).toHaveFocus();
  expect(wrong.getByRole('link', { name: 'Ver lo que ha aprendido' })).toHaveAttribute('href', '/more/learned');
  expect(server.lessons).toMatchObject([{ kind: 'reminder', points: 0, niche: 'car', price_from: null, source: 'correction', reason: null, state: 'active', text: 'Los productos de carro se venden menos aquí de lo que parece.' }]);
});

test('it can count in the score from then on, in the words of the person', async () => {
  const server = withVacuum();
  const wrong = await correct('Aquí no se vende');
  await pick(/Tenerlo siempre en cuenta.*Quita 10 puntos a los productos de carro\./);
  await press('Cambiar las palabras');
  const words = wrong.getByLabelText('Qué aprende');
  await userEvent.clear(words);
  await press('Guardar');
  expect(await wrong.findByRole('alert')).toHaveTextContent('Escribe qué debe aprender.');
  await userEvent.type(words, 'Para el carro, solo lo que se usa a diario');
  await press('Guardar');
  expect(server.lessons).toEqual([]);
  await press('Que lo aprenda');
  await wrong.findByText(/^Aprendido/);
  expect(server.lessons).toMatchObject([{ kind: 'rule', points: -10, text: 'Para el carro, solo lo que se usa a diario' }]);
});

test('it can be told not to learn it', async () => {
  const server = withVacuum();
  const wrong = await correct('El precio de aquí');
  expect(wrong.text()).toContain('En carro, los precios de aquí no son los que parecen.');
  // Nobody can say if that makes the product better or worse, so it can't count in the score.
  expect(wrong.queryByRole('radio', { name: /Tenerlo siempre/ })).not.toBeInTheDocument();
  await press('No aprender esto');
  expect(await wrong.findByText('Listo, no lo aprende.')).toHaveFocus();
  expect(server.lessons).toEqual([]);
});

test('something else is learned as the person said it, and with nothing said there is nothing to learn', async () => {
  withVacuum();
  const wrong = await correct('Otra cosa', 'Se daña con el calor');
  expect(await wrong.findByRole('heading', { name: 'Se daña con el calor' })).toBeInTheDocument();
  expect(wrong.text()).not.toContain('«Se daña');
});
test('with nothing said there is nothing to learn', async () => {
  withVacuum();
  const wrong = await correct('Otra cosa');
  expect(wrong.queryByText('¿Quieres que la app aprenda esto?')).not.toBeInTheDocument();
});
test('what it already learned is not asked again', async () => {
  const server = withVacuum();
  server.lessons = [lessonRow({ niche: 'car', text: 'Los productos de carro se venden menos aquí de lo que parece.' })];
  const wrong = await correct('Aquí no se vende');
  expect(wrong.queryByText('¿Quieres que la app aprenda esto?')).not.toBeInTheDocument();
});

test('a rule says what it counted, what it took, and what the app would have said without it', async () => {
  const server = threeLost();
  server.lessons = [lessonRow(DEAR)];
  open('/radar/p-vacuum');
  expect((await card('¿Vale la pena probarlo?')).text()).toContain('Espera');
  const used = await card('Contó algo que aprendió de ti');
  expect(used.text()).toContain('Lo de cocina caro no se me vende.-10 puntos');
  expect(used.text()).toContain('Sin eso tendría 73 de 100, y diría «Pruébalo». Lo venderías a $ 99.900.');
  expect(used.getByRole('link', { name: 'Ver lo que ha aprendido' })).toHaveAttribute('href', '/more/learned');
  const score = await card('Por qué 63 de 100');
  expect(score.text()).toContain('Lo que aprendió de ti-10');
});

test('a cheaper product is not touched by it, and one with no price either', async () => {
  threeLost(undefined, { price: 89_900, cost: 12_000 }).lessons = [lessonRow(DEAR)];
  open('/radar/p-vacuum');
  expect((await card('¿Vale la pena probarlo?')).text()).toContain('73 de 100');
  expect(screen.queryByRole('heading', { name: 'Contó algo que aprendió de ti' })).not.toBeInTheDocument();
});

test('a reminder shows with its products and leaves the score as it was', async () => {
  withVacuum().lessons = [
    lessonRow({ niche: 'car', text: 'Lavan el carro en un lavadero.', other_way: 'Pruébalo con la mitad.' }),
    lessonRow({ niche: 'pets', text: 'De mascotas.' }), lessonRow({ niche: 'car', text: 'En pausa.', state: 'paused' }), lessonRow({ niche: 'car', text: 'Que no.', state: 'refused' }),
  ];
  open('/radar/p-vacuum');
  expect((await card('Algo que aprendió de ti')).text()).toBe('Algo que aprendió de tiLavan el carro en un lavadero.Pruébalo con la mitad.Ver lo que ha aprendido');
  expect((await card('¿Vale la pena probarlo?')).text()).toContain('80 de 100');
});

test('with three alike it proposes a rule, and uses it only once the person agrees', async () => {
  const server = threeLost();
  open('/radar/p-1');
  const times = await card('Ya van 3 veces');
  expect(times.text()).toContain('Los productos de cocina a $ 92.900 o más no se te venden.');
  expect(times.getAllByRole('row').map((row) => plain(row.textContent))).toEqual(['ProductoPrecioPerdiste', 'Rallador eléctrico$ 92.900$ 74.000', 'Picador de verduras$ 94.900$ 61.000', 'Olla arrocera pequeña$ 119.900$ 112.000']);
  expect(times.text()).toContain('Busca productos de cocina que puedas vender por menos de $ 92.900.');
  expect(times.text()).toContain('Si lo aprende, los productos de cocina desde $ 92.900 tendrán 10 puntos menos.');
  expect(server.lessons).toEqual([]);
  await press('Que lo aprenda');
  expect(await screen.findByText(/^Aprendido/)).toHaveFocus();
  expect(server.lessons).toMatchObject([{ kind: 'rule', points: -10, niche: 'kitchen', price_from: 92_900, source: 'results', reason: 'price', state: 'active' }]);
});

test('what is refused is kept, and never proposed again', async () => {
  const server = threeLost();
  const router = open('/radar/p-1');
  await press('No aprender esto');
  expect(await screen.findByText('No lo aprende, y no te lo vuelve a proponer.')).toHaveFocus();
  expect(server.lessons).toMatchObject([{ state: 'refused' }]);
  await router.navigate('/radar/p-2');
  expect(await screen.findByRole('heading', { name: 'Picador de verduras' })).toBeInTheDocument();
  await screen.findByRole('heading', { name: '¿Qué crees que falló?' });
  expect(screen.queryByRole('heading', { name: 'Ya van 3 veces' })).not.toBeInTheDocument();
});

test('refusing what repeats leaves alone what the person already taught', async () => {
  const taught = lessonRow({ ...DEAR, id: 'l-taught', kind: 'reminder', points: 0, text: 'En mis palabras.', source: 'correction' });
  const server = threeLost();
  server.lessons = [taught];
  open('/radar/p-1');
  await card('Ya van 3 veces');
  await press('No aprender esto');
  await screen.findByText('No lo aprende, y no te lo vuelve a proponer.');
  expect(server.lessons).toMatchObject([{ state: 'refused', source: 'results' }, { id: 'l-taught', state: 'active', text: 'En mis palabras.', source: 'correction' }]);
});

test('after saying why a test was lost it asks the same, and three in a row take the place of what was said of one', async () => {
  const server = threeLost(['price', null, null]);
  const router = open('/radar/p-2');
  const why = await card('¿Qué crees que falló?');
  expect(why.queryByText('¿Quieres que la app aprenda esto?')).not.toBeInTheDocument();
  await pick('El precio');
  await press('Guardar');
  expect(await why.findByText('¿Quieres que la app aprenda esto?')).toBeInTheDocument();
  expect(why.text()).toContain('Los productos de cocina a $ 94.900 o más no se te venden.');
  await press('Que lo aprenda');
  await screen.findByText(/^Aprendido/);
  expect(server.lessons).toMatchObject([{ kind: 'reminder', price_from: 94_900, source: 'correction', reason: 'price' }]);

  await router.navigate('/radar/p-3');
  await screen.findByRole('heading', { name: 'Olla arrocera pequeña' });
  await pick('El precio');
  await press('Guardar');
  expect(await screen.findByRole('heading', { name: 'Ya van 3 veces' })).toBeInTheDocument();
  expect(screen.queryByText('¿Quieres que la app aprenda esto?')).not.toBeInTheDocument();
  await press('Que lo aprenda');
  await screen.findByText(/^Aprendido/);
  // Not two of the same.
  expect(server.lessons).toMatchObject([{ kind: 'rule', points: -10, price_from: 92_900, source: 'results' }]);
});

test('not knowing why teaches nothing', async () => {
  threeLost([null, null, null]);
  open('/radar/p-1');
  await pick('No sé');
  await press('Guardar');
  await screen.findByText(/^Dijiste: No sé/);
  expect(screen.queryByText('¿Quieres que la app aprenda esto?')).not.toBeInTheDocument();
});

test('all it learned is in one place, with where each thing comes from', async () => {
  const server = threeLost();
  server.profile.niches_never = ['beauty', 'health'];
  server.lessons = [
    lessonRow({ ...DEAR, id: 'l-1' }), lessonRow({ id: 'l-2', niche: 'car', text: 'Lavan el carro en un lavadero.', created_at: '2026-12-20T15:00:00Z' }),
    lessonRow({ ...DEAR, id: 'l-3', niche: 'pets', text: 'De mascotas, no.', state: 'refused' }),
  ];
  open('/more');
  await follow('Lo que la app ha aprendido');
  const rules = await card('Lo tiene siempre en cuenta');
  expect(rules.text()).toContain('Lo de cocina caro no se me vende.Quita 10 puntos a los productos de cocina desde $ 92.900.Sale de pruebas que perdiste: Rallador eléctrico, Picador de verduras y Olla arrocera pequeña.');
  expect(rules.getByRole('link', { name: 'Rallador eléctrico' })).toHaveAttribute('href', '/radar/p-1?test=t-p-1');
  expect((await card('Solo te lo recuerda')).text()).toContain('Lavan el carro en un lavadero.Sale con los productos de carro. No cambia los puntos.Lo dijiste tú el 20 de diciembre.');
  expect((await card('No lo usa')).text()).toContain('De mascotas, no.');
  const never = await card('Lo que nunca quieres vender');
  expect(never.text()).toContain('Belleza y salud. La app los descarta.');
  expect(never.getByRole('link', { name: 'Cambiarlo en tu perfil' })).toHaveAttribute('href', '/more?open=profile');
});

test('it can be paused, used again, said in other words, and forgotten after asking', async () => {
  const server = withVacuum();
  server.lessons = [lessonRow({ id: 'l-2', niche: 'car', text: 'Lavan el carro en un lavadero.' })];
  open('/more/learned');
  await press('Pausar: Lavan el carro en un lavadero.');
  expect((await card('No lo usa')).text()).toContain('Lavan el carro en un lavadero.');
  expect(server.lessons).toMatchObject([{ state: 'paused' }]);
  await press('Volver a usarlo: Lavan el carro en un lavadero.');
  const kept = await card('Solo te lo recuerda');
  await press('Cambiar: Lavan el carro en un lavadero.');
  await userEvent.clear(kept.getByLabelText('Qué aprende'));
  await userEvent.type(kept.getByLabelText('Qué aprende'), 'Todos van al lavadero');
  await userEvent.type(kept.getByLabelText('Otra forma de hacerlo'), 'Vender a lavaderos');
  await press('Guardar');
  expect(await kept.findByRole('heading', { name: 'Todos van al lavadero' })).toHaveFocus();
  expect(server.lessons).toMatchObject([{ state: 'active', text: 'Todos van al lavadero', other_way: 'Vender a lavaderos' }]);
  await press('Borrar: Todos van al lavadero');
  expect(server.lessons).toHaveLength(1);
  await press('Sí, borrar');
  expect(await screen.findByText(/^Todavía nada/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Lo que la app ha aprendido' })).toHaveFocus();
  expect(server.lessons).toEqual([]);
});

test('a rule that something went against says so, and only reminds', async () => {
  const server = threeLost(['delivery', 'delivery', 'delivery']);
  server.lessons = [lessonRow({ niche: 'car', kind: 'rule', points: 10, source: 'results', reason: null, text: 'Lo de carro se te vende bien.' })];
  server.checks = server.checks.map((check) => (check.product_id === 'p-1' ? { ...check, niche: 'car' } : check));
  open('/more/learned');
  const kept = await card('Solo te lo recuerda');
  expect(kept.text()).toContain('Era una regla. Perdiste con Rallador eléctrico, así que volvió a ser un recordatorio.');
  expect(screen.queryByRole('heading', { name: 'Lo tiene siempre en cuenta' })).not.toBeInTheDocument();
});

test('with nothing learned it says how that happens', async () => {
  fakeServer(profile);
  open('/more/learned');
  expect(await screen.findByText(/^Todavía nada\. Cuando le digas que algo no te cuadra/)).toBeInTheDocument();
});

test('what it learned also shows in the answer of "ask your app"', async () => {
  threeLost().lessons = [lessonRow(DEAR)];
  open('/radar/p-vacuum');
  await screen.findByRole('heading', { name: 'Contó algo que aprendió de ti' });
  await follow('Preguntar');
  await press('¿Por qué dice «Espera»?');
  await waitFor(() => { expect(screen.getByRole('dialog')).toHaveTextContent('Contó algo que aprendió de ti: -10 puntos.'); });
});
