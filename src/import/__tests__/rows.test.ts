import { describe, expect, test } from 'vitest';

import { type Field, guessColumns, isPersonal } from '../columns.ts';
import { rowId } from '../ids.ts';
import { type Answers, doneOf, questionsOf, sortOut, toExpenses, toOrders } from '../rows.ts';
import type { Table } from '../table.ts';

const TODAY = '2026-12-23';
const table = (headers: string[], ...rows: string[][]): Table => ({ headers, rows: rows.map((cells, index) => ({ at: index + 2, cells })) });
const HEADERS = ['ID', 'FECHA', 'PRODUCTO', 'TOTAL', 'PRECIO FLETE', 'ESTATUS', 'TELÉFONO'];
const COLUMNS = new Map<number, Field>([[0, 'number'], [1, 'day'], [2, 'product'], [3, 'amount'], [4, 'shipping'], [5, 'state']]);
const ANSWERS: Answers = { order: 'dmy', kinds: new Map([['entregado', 'delivered'], ['en reparto', 'shipped'], ['borrador', 'skip']]), today: TODAY };
const row = (change: Partial<Record<Field, string>> = {}) => [change.number ?? '48211', change.day ?? '2026-12-03', change.product ?? 'Rodillo quitapelos', change.amount ?? '59.900', change.shipping ?? '14.500', change.state ?? 'ENTREGADO', '300 000 0000'];
const orders = (...rows: string[][]) => toOrders(table(HEADERS, ...rows), COLUMNS, ANSWERS);

describe('guessing the columns', () => {
  const guess = (kind: 'orders' | 'expenses', headers: string[]) => Object.fromEntries([...guessColumns(kind, headers)].map(([index, field]) => [headers[index] ?? '', field] as const));

  test('of a report of orders', () => {
    expect(guess('orders', [...HEADERS, 'NOMBRE CLIENTE', 'CANTIDAD', 'FECHA DE ENTREGA'])).toEqual({
      ID: 'number', FECHA: 'day', PRODUCTO: 'product', TOTAL: 'amount', 'PRECIO FLETE': 'shipping', ESTATUS: 'state', CANTIDAD: 'units', 'FECHA DE ENTREGA': 'ended',
    });
  });

  test('the number of the shop, in the file of a supplier', () => {
    expect(guess('orders', ['ID', 'NÚMERO DE PEDIDO EN SHOPIFY', 'FECHA'])).toEqual({ ID: 'number', 'NÚMERO DE PEDIDO EN SHOPIFY': 'shop', FECHA: 'day' });
    const columns = new Map([...COLUMNS, [6, 'shop' as const]]);
    const number = (text: string) => { const cells = row(); cells[6] = text; return toOrders(table(HEADERS, cells), columns, ANSWERS).orders[0]?.number; };
    expect(['#1041', ' 1041 ', 'CO-1041-A', '#', '', 'x'.repeat(31)].map(number)).toEqual(['1041', '1041', 'CO-1041-A', null, null, null]);
  });

  test('of others, in Spanish and English', () => {
    expect(guess('orders', ['# de venta', 'Fecha de venta', 'Estado', 'Unidades', 'Ingresos por productos (COP)', 'Costos de envío', 'Total (COP)', 'Título de la publicación', 'Comprador'])).toEqual({
      '# de venta': 'number', 'Fecha de venta': 'day', Estado: 'state', Unidades: 'units', 'Ingresos por productos (COP)': 'amount', 'Costos de envío': 'shipping', 'Título de la publicación': 'product',
    });
    expect(guess('orders', ['Order ID', 'Created at', 'Total', 'Shipping', 'Lineitem quantity', 'Lineitem name', 'Fulfillment Status', 'Billing Phone'])).toEqual({
      // What a shop calls "Shipping" is what the customer paid for it, not what it cost.
      'Order ID': 'number', 'Created at': 'day', Total: 'amount', 'Lineitem quantity': 'units', 'Lineitem name': 'product', 'Fulfillment Status': 'state',
    });
    expect(guess('expenses', ['Día', 'Nombre de la campaña', 'Importe gastado (COP)', 'Tipo'])).toEqual({ Día: 'day', 'Nombre de la campaña': 'note', 'Importe gastado (COP)': 'amount', Tipo: 'kind' });
  });

  test('what looks like data of a customer is never one of them', () => {
    const personal = ['TELÉFONO', 'Nombre cliente', 'E-mail', 'DIRECCIÓN DE ENTREGA', 'CIUDAD DESTINO', 'Cédula', 'NRO DE IDENTIFICACION', 'Billing Phone', 'Comprador', 'Notas del cliente', 'Nombre', 'Celular'];
    expect(personal.filter((header) => !isPersonal(header))).toEqual([]);
    expect(guess('orders', personal)).toEqual({});
    expect(guess('expenses', personal)).toEqual({});
    expect(HEADERS.filter(isPersonal)).toEqual(['TELÉFONO']);
  });
});

describe('orders', () => {
  test('a row as it should be', () => {
    expect(orders(row())).toEqual({
      orders: [{ at: 2, key: ['48211', '2026-12-03'], product: 'Rodillo quitapelos', units: 1, amount: 59_900, day: '2026-12-03', state: 'delivered', stateDay: '2026-12-03', knowsDay: false, shipping: 14_500, number: null, supplierNumber: '48211' }],
      problems: [], repeated: 0, skipped: 0,
    });
  });

  test.each(['59.900', '59900', '$ 59.900', '59900.00', '59.900,00', '$59,900', 'COP 59.900'])('%s is the same amount', (amount) => {
    expect(orders(row({ amount })).orders).toMatchObject([{ amount: 59_900 }]);
  });

  test.each([
    ['2026-12-03', '2026-12-03'], ['2026-12-03T14:35:00.000-05:00', '2026-12-03'], ['2026-12-03 14:35:00 -0500', '2026-12-03'], ['2026/12/3', '2026-12-03'], ['03/12/2026', '2026-12-03'], ['3-12-26', '2026-12-03'],
    ['03/12/2026 14:35', '2026-12-03'], ['3 de diciembre de 2026 14:35 hs.', '2026-12-03'], ['3 dic 2026', '2026-12-03'], ['23/12/2026', '2026-12-23'],
  ])('%s is a day', (day, is) => { expect(orders(row({ day })).orders).toMatchObject([{ day: is }]); });

  test('what is missing or makes no sense is told with its row, and is not brought', () => {
    const { orders: found, problems } = orders(
      row({ day: '' }), row({ day: '31/02/2026' }), row({ day: '2026-12-24' }), row({ amount: '' }), row({ amount: '59,5' }), row({ amount: '0' }), row({ shipping: 'gratis' }), row(),
    );
    expect(found.map(({ at }) => at)).toEqual([9]);
    expect(problems).toEqual([
      { at: 2, what: 'import.wrong.day' }, { at: 3, what: 'import.wrong.day' }, { at: 4, what: 'import.wrong.future' }, { at: 5, what: 'import.wrong.amount' }, { at: 6, what: 'import.wrong.amount' }, { at: 7, what: 'import.wrong.amount' }, { at: 8, what: 'import.wrong.shipping' },
    ]);
    expect(toOrders(table(['F', 'T', 'C'], ['2026-12-03', '100', '1.5']), new Map([[0, 'day'], [1, 'amount'], [2, 'units']]), { ...ANSWERS, kinds: new Map([['', 'placed']]) }).problems).toEqual([{ at: 2, what: 'import.wrong.units' }]);
  });

  test('the shipping of one that never left costs nothing yet', () => {
    const kinds = new Map([['a', 'placed'], ['b', 'cancelled'], ['c', 'returned'], ['d', 'shipped']]) as Answers['kinds'];
    const found = toOrders(table(HEADERS, row({ number: '1', state: 'A' }), row({ number: '2', state: 'B' }), row({ number: '3', state: 'C' }), row({ number: '4', state: 'D' }), row({ number: '5', state: 'D', shipping: '0' })), COLUMNS, { ...ANSWERS, kinds });
    expect(found.orders.map(({ shipping }) => shipping)).toEqual([null, null, 14_500, 14_500, null]);
  });

  test('the day it arrived, when the file says it and it makes sense', () => {
    const columns = new Map<number, Field>([...COLUMNS, [6, 'ended']]);
    const ended = (day: string) => { const cells = row(); cells[6] = day; return toOrders(table(HEADERS, cells), columns, ANSWERS).orders[0]; };
    expect(ended('08/12/2026')).toMatchObject({ stateDay: '2026-12-08', knowsDay: true });
    expect(ended('')).toMatchObject({ stateDay: '2026-12-03', knowsDay: false });
    expect(ended('2026-12-01')).toMatchObject({ stateDay: '2026-12-03', knowsDay: false });
    expect(ended('2027-01-01')).toMatchObject({ stateDay: '2026-12-03', knowsDay: false });
  });

  test('several rows with the number of one order bring only the first, so its total is not added twice', () => {
    const found = orders(row(), row({ product: 'Taza' }), row({ number: '48212' }), row({ day: '2026-12-04' }));
    expect(found.orders.map(({ at }) => at)).toEqual([2, 4, 5]);
    expect(found.repeated).toBe(1);
  });

  test('a state the person doesn\'t want stays out, and is counted', () => {
    expect(orders(row({ state: 'Borrador' }), row())).toMatchObject({ skipped: 1, orders: [{ at: 3 }], problems: [] });
  });

  test('nothing of the customer is in what comes out', () => {
    expect(JSON.stringify(orders(row(), row({ number: '2' })))).not.toContain('300 000');
  });

  test('text that is too long for a product is cut, not refused', () => {
    expect(orders(row({ product: 'á'.repeat(130) })).orders[0]?.product).toBe('á'.repeat(120));
  });
});

describe('what has to be asked', () => {
  const asked = (...days: string[]) => questionsOf(table(HEADERS, ...days.map((day) => row({ day }))), COLUMNS).day;
  test('03/12 could be two days, unless another row settles it', () => {
    expect(asked('03/12/2026', '04/12/2026')).toEqual({ example: '03/12/2026', dmy: '2026-12-03', mdy: '2026-03-12' });
    expect(asked('03/12/2026', '23/12/2026')).toBe('dmy');
    expect(asked('03/12/2026', '12/23/2026')).toBe('mdy');
    expect(asked('12/12/2026', '2026-12-03')).toBe('dmy');
  });

  test('the answer changes the day', () => {
    expect(toOrders(table(HEADERS, row({ day: '03/12/2026' })), COLUMNS, { ...ANSWERS, order: 'mdy' }).orders).toMatchObject([{ day: '2026-03-12' }]);
  });

  test('each state and each product once, whatever its letters', () => {
    const { kinds, products } = questionsOf(table(HEADERS, row(), row({ state: 'Entregado ' }), row({ state: 'EN REPARTO', product: 'RODILLO QUITAPELOS' }), row({ state: '', product: 'Taza' })), COLUMNS);
    expect(kinds).toEqual([['entregado', 'ENTREGADO'], ['en reparto', 'EN REPARTO'], ['', '']]);
    expect(products).toEqual([['rodillo quitapelos', 'Rodillo quitapelos'], ['taza', 'Taza']]);
  });

  test('with no column for it, it is asked once for all of them', () => {
    const { kinds, products } = questionsOf(table(HEADERS, row(), row()), new Map([[1, 'day'], [3, 'amount']]));
    expect([kinds, products]).toEqual([[['', '']], [['', '']]]);
  });
});

test('expenses: a day, an amount and what it was', () => {
  const file = table(['Día', 'Gastado', 'Campaña'], ['2026-12-03', '35.000', 'Rodillo frío'], ['2026-12-04', '-5.000', ''], ['2026-12-05', '1.000', 'x'.repeat(300)]);
  const { expenses, problems } = toExpenses(file, new Map([[0, 'day'], [1, 'amount'], [2, 'note']]), { ...ANSWERS, kinds: new Map([['', 'ad_spend']]) });
  expect(expenses).toEqual([
    { at: 2, key: ['2026-12-03', '35000', '', 'rodillo frio'], type: 'ad_spend', amount: 35_000, day: '2026-12-03', product: '', note: 'Rodillo frío' },
    expect.objectContaining({ at: 4, note: 'x'.repeat(280) }),
  ]);
  // One may be money that came in. Guessing would turn it into a cost.
  expect(problems).toEqual([{ at: 3, what: 'import.wrong.expense' }]);
});

test('an email or a cell phone in a note isn\'t kept', () => {
  const file = table(['Día', 'Valor', 'Detalle'], ['2026-12-03', '35.000', 'Devolución a Ana 300 123 4567, ana@example.com']);
  const { expenses } = toExpenses(file, new Map([[0, 'day'], [1, 'amount'], [2, 'note']]), { ...ANSWERS, kinds: new Map([['', 'other']]) });
  expect(JSON.stringify(expenses)).not.toMatch(/300|example/);
  expect(expenses).toMatchObject([{ amount: 35_000, note: 'Devolución a Ana (…), (…@…)' }]);
});

describe('recognizing what is already there', () => {
  test('the same row always gets the same id, another one another, and two alike are two', async () => {
    const id = await rowId(['order', '48211', '2026-12-03'], 0);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(await rowId(['order', '48211', '2026-12-03'], 0)).toBe(id);
    const others = await Promise.all([rowId(['order', '48211', '2026-12-03'], 1), rowId(['expense', '48211', '2026-12-03'], 0), rowId(['order', '4821', '12026-12-03'], 0), rowId(['order', '48211', '2026-12-04'], 0)]);
    expect(new Set([id, ...others]).size).toBe(5);
  });

  test('without a number, what can change later is not part of it', () => {
    const columns = new Map([...COLUMNS].filter(([, field]) => field !== 'number'));
    const [before, after] = [row({ state: 'EN REPARTO', shipping: '' }), row()].map((cells) => toOrders(table(HEADERS, cells), columns, ANSWERS).orders[0]?.key);
    expect(before).toEqual(['', '2026-12-03', 'rodillo quitapelos', '1', '59900']);
    expect(after).toEqual(before);
  });

  test('what is new, what changed, what was there, and what looks written by hand', () => {
    const file = [{ id: 'a', done: 'moved', likes: ['x'] }, { id: 'b', done: 'kept', likes: ['x'] }, { id: 'c', done: 'saved', likes: ['z', 'x'] }, { id: 'd', done: 'saved', likes: ['x'] }, { id: 'e', done: 'saved', likes: ['y'] }, { id: 'f', done: 'stays', likes: ['x'] }] as const;
    const found = sortOut(file, ['x']);
    const ids = Object.fromEntries(Object.entries(found).map(([group, rows]) => [group, rows.map(({ id }) => id)]));
    // There is only one by hand like "c" and "d", so only one of them can be it.
    expect(ids).toEqual({ fresh: ['d', 'e'], moved: ['a'], had: ['b'], stays: ['f'], alike: ['c'] });
  });

  test('an order is what happens to all its products', () => {
    expect([doneOf(['saved', 'saved']), doneOf(['kept', 'saved']), doneOf(['stays', 'moved']), doneOf(['kept', 'stays']), doneOf(['kept'])]).toEqual(['saved', 'moved', 'moved', 'stays', 'kept']);
  });
});
