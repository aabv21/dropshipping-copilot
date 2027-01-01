import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow, fakeServer, orderRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const HEAD = 'ID;FECHA;PRODUCTO;TOTAL;PRECIO FLETE;ESTATUS;TELÉFONO';
const line = (id: number, change: { day?: string; product?: string; total?: string; state?: string } = {}) =>
  [String(id), change.day ?? '03/12/2026', change.product ?? 'Rodillo quitapelos', change.total ?? '59.900', '14.500', change.state ?? 'ENTREGADO', '3000000000'].join(';');
const csv = (...lines: string[]) => new File([[HEAD, ...lines].join('\n')], 'pedidos-diciembre.csv');

const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
const pick = async (name: string | RegExp, option: string) => { await userEvent.selectOptions(await screen.findByRole('combobox', { name }), option); };
const choose = async (file: File) => { await userEvent.upload(await screen.findByLabelText(/^Elegir (el archivo|otro)/), file); };
/** The rows of a table as text. */
const told = (table: HTMLElement) => within(table).getAllByRole('row').map((row) => plain([...row.children].map(({ textContent }) => textContent).join(': ')));

test('brings the orders of a file, after showing what it understood', async () => {
  const server = fakeServer(profile);
  server.products.push({ id: 'p-1', name: 'Rodillo quitapelos' });
  open('/ledger');
  await userEvent.click(await screen.findByRole('link', { name: 'Traer un archivo' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Traer un archivo' })).toBeInTheDocument();
  expect(screen.getByText(/5 MB y 2.000 filas/)).toBeInTheDocument();
  await choose(csv(line(1), line(2, { state: 'EN REPARTO' }), line(3, { state: 'DEVOLUCION', product: 'Taza que mezcla sola' }), line(4, { day: '' })));

  expect(await screen.findByRole('heading', { name: 'pedidos-diciembre.csv' })).toHaveFocus();
  expect(screen.getByText('Tiene 4 pedidos. ¿La app entendió bien cada columna?')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'TOTAL' })).toHaveDisplayValue('Lo que paga el cliente');
  // The phone of a customer isn't shown, and isn't brought.
  expect(screen.getByRole('combobox', { name: 'TELÉFONO' })).toHaveDisplayValue('No traer');
  expect(screen.getByText('Dato de tu cliente')).toBeInTheDocument();
  expect(screen.queryByText('3000000000')).not.toBeInTheDocument();

  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('Di cómo se escribe la fecha.');
  await userEvent.click(screen.getByRole('radio', { name: '3 de diciembre' }));
  expect(screen.getByRole('combobox', { name: 'EN REPARTO' })).toHaveDisplayValue('En camino');
  // The one it knows isn't asked.
  expect(screen.queryByRole('combobox', { name: 'Rodillo quitapelos' })).not.toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Taza que mezcla sola' })).toHaveDisplayValue('Es nuevo: crearlo');
  await press('Seguir');

  const fresh = await card('Pedidos nuevos');
  expect(fresh.text()).toContain('3De los 4 que tiene el archivo. Suman $ 179.700.');
  expect(told(fresh.getByRole('table'))).toEqual(['Llegaron: 1', 'Volvieron: 1', 'En camino: 1', 'Envíos que se anotan como gasto: $ 43.500']);
  expect(fresh.text()).toContain('Se crea 1 producto: Taza que mezcla sola.');
  expect(fresh.text()).toContain('El archivo no dice qué día llegó o volvió cada uno, así que se anotan con la fecha del pedido.');
  const others = await card('El otro');
  expect(told(others.getByRole('table'))).toEqual(['Fila 5: No tiene una fecha que se entienda']);
  // It only looked.
  expect(server.calls.filter(({ method }) => method === 'POST').map(({ body }) => (body as { p_look?: boolean }).p_look)).toEqual([true]);
  expect([server.orders, server.products.length]).toEqual([[], 1]);

  await press('Traer 3 pedidos');
  expect(await screen.findByRole('heading', { name: 'Listo: entraron 3 pedidos' })).toHaveFocus();
  expect(server.orders.map(({ state, placed_on, amount_minor }) => [state, placed_on, amount_minor])).toEqual([['delivered', '2026-12-03', 59_900], ['shipped', '2026-12-03', 59_900], ['returned', '2026-12-03', 59_900]]);
  // They look the same, so each one keeps the number of the file.
  expect(server.orders.map(({ supplier_number }) => supplier_number)).toEqual(['1', '2', '3']);
  expect(server.products.map(({ name }) => name)).toEqual(['Rodillo quitapelos', 'Taza que mezcla sola']);
  expect(JSON.stringify(server.calls)).not.toContain('3000000000');
  expect(screen.getByRole('link', { name: 'Ver los pedidos' })).toHaveAttribute('href', '/ledger/orders');
});

test('the same file again brings nothing, and a later one only what changed', async () => {
  const server = fakeServer(profile);
  open('/ledger/import');
  const bring = async (file: File) => { await choose(file); await userEvent.click(await screen.findByRole('radio', { name: '3 de diciembre' })); await press('Seguir'); };
  await bring(csv(line(1), line(2, { state: 'EN REPARTO' })));
  await press('Traer 2 pedidos');
  await press('Traer otro archivo');
  await bring(csv(line(1), line(2, { state: 'EN REPARTO' })));
  expect((await card('Nada nuevo')).text()).toContain('Los 2 pedidos del archivo ya los tenías. No se repiten.');
  expect(screen.queryByRole('button', { name: /^Traer|^Actualizar/ })).not.toBeInTheDocument();

  await press('Volver a las columnas');
  await bring(csv(line(1), line(2)));
  expect((await card('Ahora sabes cómo terminaron')).text()).toContain('1De los 2 que tiene el archivo. Ya los tenías.');
  expect((await card('El otro')).text()).toContain('1 ya lo tenías');
  await press('Actualizar 1 pedido');
  expect(await screen.findByRole('heading', { name: 'Listo: se actualizó 1 pedido' })).toBeInTheDocument();
  expect(server.orders.map(({ state }) => state)).toEqual(['delivered', 'delivered']);
});

test('one that was written by hand isn\'t brought again unless the person says it is another', async () => {
  const server = fakeServer(profile);
  server.products.push({ id: 'p-1', name: 'Rodillo quitapelos' });
  server.orders.push(orderRow({ product_id: 'p-1', amount_minor: 59_900, placed_on: '2026-12-03', state: 'delivered', delivered_on: '2026-12-05' }));
  open('/ledger/import');
  await choose(csv(line(1), line(2), line(3, { day: '13/12/2026' })));
  await press('Seguir');
  const others = await card('El otro');
  expect(others.text()).toContain('1 se parece a uno que anotaste a mano');
  expect(screen.getByRole('button', { name: 'Traer 2 pedidos' })).toBeInTheDocument();
  await userEvent.click(others.getByRole('radio', { name: 'Es otro, traerlo' }));
  await press('Traer 3 pedidos');
  expect(await screen.findByRole('heading', { name: 'Listo: entraron 3 pedidos' })).toBeInTheDocument();
});

test('asks what it doesn\'t know, and what a column is can be changed', async () => {
  fakeServer(profile);
  open('/ledger/import');
  await choose(csv(line(1, { day: '2026-12-03', state: 'OFICINA' }), line(2, { day: '2026-12-03' })));
  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('Di qué quiere decir cada uno.');
  expect(screen.getByRole('combobox', { name: 'OFICINA' })).toHaveFocus();
  await pick('OFICINA', 'No traerlos');
  await pick('TOTAL', 'No traer');
  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('Falta decir qué columna es «Lo que paga el cliente».');
  // A thing can only be in one column: the other lets it go.
  await pick('PRECIO FLETE', 'Lo que paga el cliente');
  await pick('TOTAL', 'Lo que paga el cliente');
  expect(screen.getByRole('combobox', { name: 'PRECIO FLETE' })).toHaveDisplayValue('No traer');
  await press('Seguir');
  expect((await card('El otro')).text()).toContain('1 no se trae');
  expect((await card('Pedidos nuevos')).text()).toContain('59.900');
  // Going back doesn't lose what was answered.
  await press('Volver a las columnas');
  expect(screen.getByRole('combobox', { name: 'OFICINA' })).toHaveDisplayValue('No traerlos');
});

test.each(['orders', 'expenses'] as const)('%s with more new products than fit: it says so where they are chosen', async (kind) => {
  const server = fakeServer(profile);
  server.products = Array.from({ length: 499 }, (_, index) => ({ id: `p-${String(index)}`, name: `Objeto ${String(index)}` }));
  open('/ledger/import');
  if (kind === 'expenses') await userEvent.click(await screen.findByRole('radio', { name: 'Gastos' }));
  await choose(kind === 'orders' ? csv(line(1, { day: '23/12/2026' }), line(2, { day: '23/12/2026', product: 'Taza que mezcla sola' }))
    : new File(['FECHA;TIPO;PRODUCTO;VALOR\n23/12/2026;Publicidad;Rodillo quitapelos;5000\n23/12/2026;Publicidad;Taza que mezcla sola;6000'], 'gastos.csv'));
  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('Productos nuevos que crearía el archivo: 2. Te queda lugar para 1: ya tienes 499, y lo máximo son 500. Elige uno de los tuyos para los que ya tengas.');
  expect(server.calls.filter(({ method }) => method === 'POST')).toEqual([]);
  // One of them is one that is there already, and then it fits.
  await pick('Taza que mezcla sola', 'Objeto 7');
  await press('Seguir');
  expect(await screen.findByText('Se crea 1 producto: Rodillo quitapelos.')).toBeVisible();
});

test('expenses: what each one was, and in which product', async () => {
  const server = fakeServer(profile);
  server.products.push({ id: 'p-1', name: 'Rodillo quitapelos' });
  server.entries.push(entryRow({ type: 'ad_spend', day: '2026-12-05', amount_minor: 40_000, main_minor: 40_000 }));
  open('/ledger/import');
  await userEvent.click(await screen.findByRole('radio', { name: 'Gastos' }));
  await choose(new File(['Día,Importe gastado (COP),Producto,Nombre de la campaña\n2026-12-03,"35.000",Rodillo,Prueba 1\n2026-12-04,"36.000",,Prueba 1\n2026-12-05,"40.000",,Prueba 1'], 'anuncios.csv'));
  await pick('Todos los gastos', 'Publicidad');
  await pick('Rodillo', 'Rodillo quitapelos');
  await press('Seguir');
  const fresh = await card('Gastos nuevos');
  expect(fresh.text()).toContain('De los 3 que tiene el archivo. Suman $ 71.000.');
  expect((await card('El otro')).text()).toContain('1 se parece a uno que anotaste a mano');
  await press('Traer 2 gastos');
  expect(await screen.findByRole('heading', { name: 'Listo: entraron 2 gastos' })).toHaveFocus();
  expect(server.entries.slice(1).map(({ type, day, main_minor, product_id, note }) => [type, day, main_minor, product_id, note])).toEqual([
    ['ad_spend', '2026-12-03', 35_000, 'p-1', 'Prueba 1'], ['ad_spend', '2026-12-04', 36_000, null, 'Prueba 1'],
  ]);
  expect(screen.getByRole('link', { name: 'Ver las cuentas' })).toHaveAttribute('href', '/ledger');
});

test('expenses: the words people use for each kind are known', async () => {
  fakeServer(profile);
  open('/ledger/import');
  await userEvent.click(await screen.findByRole('radio', { name: 'Gastos' }));
  const kinds = [['Pago al proveedor', 'Producto'], ['Fletes', 'Envío'], ['Pauta', 'Publicidad'], ['Comisión de pago', 'Comisión por cobrar'], ['Impuestos', 'Impuesto'], ['Herramientas', 'Herramienta'], ['EMPAQUE', 'Otro gasto'], ['Envío', 'Envío']] as const;
  await choose(new File([['Fecha;Tipo;Valor', ...kinds.map(([word], index) => `2026-12-0${String(index + 1)};${word};10.000`), '2026-12-09;Almuerzo;10.000', '2026-12-10;Devoluciones;10.000'].join('\n')], 'gastos.csv'));
  for (const [word, kind] of kinds) expect(await screen.findByRole('combobox', { name: word })).toHaveDisplayValue(kind);
  // One it doesn't know is asked, and so is one that may be two things.
  for (const word of ['Almuerzo', 'Devoluciones']) expect(screen.getByRole('combobox', { name: word })).toHaveDisplayValue('Elige');
});

/** The products take their time to be read, until what it gives is called. */
function slowProducts() {
  const { fetch: real } = globalThis;
  let arrive = () => undefined as unknown;
  const wait = new Promise((resolve) => { arrive = () => { resolve(null); }; });
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input instanceof Request ? input.url : input).includes('/products?')) await wait;
    return real(input, init);
  });
  return () => { arrive(); };
}

test('going on before the products were read waits for them, instead of saying that they failed', async () => {
  fakeServer(profile).products = [{ id: 'p-brush', name: 'Cepillo' }];
  const arrived = slowProducts();
  open('/ledger/import');
  await choose(csv(line(1, { day: '2026-12-03', product: 'Cepillo' })));
  await press('Seguir');
  expect(screen.queryByRole('alert')).toBeNull();
  arrived();
  expect(await screen.findByRole('button', { name: 'Traer 1 pedido' })).toBeInTheDocument();
});

test('and stops at a product that has to be asked about', async () => {
  fakeServer(profile).products = [{ id: 'p-brush', name: 'Cepillo para gatos' }];
  const arrived = slowProducts();
  open('/ledger/import');
  await choose(csv(line(1, { day: '2026-12-03', product: 'Cepillo gatos' })));
  await press('Seguir');
  arrived();
  expect(await screen.findByRole('alert')).toHaveTextContent('Di de qué producto son.');
  expect(screen.queryByRole('button', { name: 'Traer 1 pedido' })).toBeNull();
  await press('Seguir');
  expect(await screen.findByRole('button', { name: 'Traer 1 pedido' })).toBeInTheDocument();
});

test('when the connection drops halfway it says how many entered, and the rest can follow', async () => {
  const server = fakeServer(profile);
  const { fetch: real } = globalThis;
  let batches = 0;
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    // Before bringing them it asks the same with `p_look`, to say what will happen: that isn't what is cut here.
    if (!String(input instanceof Request ? input.url : input).endsWith('/import_orders') || (init?.body as string).includes('"p_look":true')) return real(input, init);
    batches += 1;
    return batches === 2 ? Promise.reject(new TypeError('Failed to fetch')) : real(input, init);
  });
  open('/ledger/import');
  await choose(csv(...Array.from({ length: 250 }, (_, index) => line(index + 1, { day: '2026-12-03' }))));
  await press('Seguir');
  await press('Traer 250 pedidos');
  expect(await screen.findByRole('alert')).toHaveTextContent('Entraron 200 de 250, y ahí se cortó.');
  await press('Traer 50 pedidos');
  expect(await screen.findByRole('heading', { name: 'Listo: entraron 50 pedidos' })).toBeInTheDocument();
  expect(server.orders).toHaveLength(250);
});

test.each([
  [new File(['A;B\n'], 'x.csv'), 'Ese archivo no tiene filas.'],
  [new File(['<html></html>'], 'x.xls'), 'Ábrelo en Excel o en Google Sheets y guárdalo como .xlsx o .csv.'],
  [new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.csv'), 'Pesa demasiado.'],
  [new File([`A;B\n${'1;2\n'.repeat(2_001)}`], 'x.csv'), 'Tiene más de 2.000 filas.'],
])('a file that can\'t be read says what to do', async (file, says) => {
  fakeServer(profile);
  open('/ledger/import');
  await choose(file);
  expect(await screen.findByRole('alert')).toHaveTextContent(says);
  expect(screen.getByLabelText(/^Elegir el archivo/)).toBeInTheDocument();
});

test('a column with a different text in each row is probably not the one', async () => {
  fakeServer(profile);
  open('/ledger/import');
  await choose(csv(...Array.from({ length: 40 }, (_, index) => line(index + 1, { day: '2026-12-03', state: `Estado ${String(index)}` }))));
  expect(await screen.findByText('«ESTATUS» tiene 40 textos distintos. ¿Seguro que es esa columna?')).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Estado 1' })).not.toBeInTheDocument();
  await press('Seguir');
  expect(await screen.findByRole('alert')).toHaveTextContent('¿Seguro que es esa columna?');
});

test('without connection nothing is brought, because it can\'t see what is already there', async () => {
  const server = fakeServer(profile);
  open('/ledger/import');
  await choose(csv(line(1, { day: '2026-12-03' })));
  server.online = false;
  await press('Seguir');
  expect(await screen.findByText('No se pudieron cargar tus datos. Seguiremos intentando.', undefined, { timeout: 5_000 })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Traer/ })).not.toBeInTheDocument();
});
