import { expect, test } from 'vitest';

import { CUSTOMER, LAMP_ROW, ROLLER_ROW, SHOP_HEADERS, shopCells, shopRows } from '../../test/shop.ts';
import { isShopify, readShopify, shopNames } from '../shopify.ts';

const TODAY = '2026-12-23';
const tableOf = (rows: ReturnType<typeof shopRows>, headers: readonly string[] = SHOP_HEADERS) => ({ headers: [...headers], rows: shopCells(rows, headers).map((cells, index) => ({ at: index + 2, cells })) });
const read = (...rows: ReturnType<typeof shopRows>[]) => readShopify(tableOf(rows.flat()), TODAY);
const one = (...args: Parameters<typeof shopRows>) => {
  const [order, ...others] = read(shopRows(...args)).orders;
  if (order === undefined || others.length > 0) throw new Error('it is not one');
  return order;
};
const BOTH = [{ Total: '151800.00' }, ROLLER_ROW] as const;

test('it is known by its columns, in any order', () => {
  expect(isShopify(SHOP_HEADERS)).toBe(true);
  expect(isShopify(['ID', 'FECHA', 'PRODUCTO', 'TOTAL', 'ESTATUS'])).toBe(false);
  const shuffled = SHOP_HEADERS.toReversed();
  expect(isShopify(shuffled)).toBe(true);
  expect(readShopify(tableOf(shopRows('#1041', ...BOTH), shuffled), TODAY)).toEqual(readShopify(tableOf(shopRows('#1041', ...BOTH)), TODAY));
});

test('an order in several rows is one, shared among its products', () => {
  const table = tableOf([...shopRows('#1041', ...BOTH), ...shopRows('#1042')]);
  expect(shopNames(table)).toEqual(['Lámpara de luna', 'Rodillo quitapelos']);
  const { orders, ...rest } = readShopify(table, TODAY);
  expect(rest).toEqual({ total: 2, problems: [], foreign: 0, several: 1 });
  expect(orders.map(({ at, number, product, units, amount, day }) => [at, number, product, units, amount, day])).toEqual([
    [2, '1041', 'Lámpara de luna', 1, 108_475, '2026-12-05'], [3, '1041', 'Rodillo quitapelos', 1, 43_325, '2026-12-05'], [4, '1042', 'Lámpara de luna', 1, 99_900, '2026-12-05'],
  ]);
  expect(new Set(orders.map(({ key }) => key.join())).size).toBe(3);
});

test('what each one weighs is its price, its units and its discount', () => {
  expect(read(shopRows('#1', { 'Total': '239700.00', 'Lineitem quantity': '2' }, ROLLER_ROW)).orders.map(({ units, amount }) => [units, amount])).toEqual([[2, 199_800], [1, 39_900]]);
  expect(read(shopRows('#1', { 'Total': '99800.00', 'Lineitem discount': '40000.00' }, ROLLER_ROW)).orders.map(({ amount }) => amount)).toEqual([59_900, 39_900]);
  // Twice in the file, in two colors with one name.
  expect(one('#1', { Total: '199800.00' }, LAMP_ROW)).toMatchObject({ units: 2, amount: 199_800 });
});

test('nothing of the customer is in it', () => {
  const text = JSON.stringify(read(shopRows('#1041', ...BOTH)));
  expect(Object.values(CUSTOMER).filter((word) => text.includes(word))).toEqual([]);
});

test('where each one is', () => {
  const state = (more: Record<string, string>) => { const { state: now, stateDay, knowsDay } = one('#1', more); return `${now} ${stateDay} ${String(knowsDay)}`; };
  expect(state({ 'Financial Status': 'paid', 'Paid at': '2026-12-06 08:00:00 -0500' })).toBe('placed 2026-12-05 false');
  // It never says that it arrived.
  expect(state({ 'Fulfillment Status': 'fulfilled', 'Fulfilled at': '2026-12-07 08:00:00 -0500' })).toBe('shipped 2026-12-07 true');
  expect(state({ 'Fulfillment Status': 'partial' })).toBe('shipped 2026-12-05 false');
  expect(state({ 'Cancelled at': '2026-12-08 08:00:00 -0500' })).toBe('cancelled 2026-12-08 true');
  // After it left, it came back that day.
  expect(state({ 'Cancelled at': '2026-12-09 08:00:00 -0500', 'Fulfillment Status': 'fulfilled', 'Fulfilled at': '2026-12-07 08:00:00 -0500' })).toBe('returned 2026-12-09 true');
  expect(state({ 'Financial Status': 'refunded', 'Refunded Amount': '99900.00' })).toBe('cancelled 2026-12-05 false');
  expect(state({ 'Financial Status': 'refunded', 'Refunded Amount': '99900.00', 'Fulfillment Status': 'fulfilled', 'Fulfilled at': '2026-12-07 08:00:00 -0500' })).toBe('returned 2026-12-07 false');
  expect(one('#1', { 'Financial Status': 'partially_refunded', 'Refunded Amount': '20000.00' }).amount).toBe(79_900);
});

test('what can\'t be brought is said', () => {
  const { orders, problems, foreign, total } = read(
    shopRows('#1', { Currency: 'USD', Total: '25.50' }), shopRows('#2', { 'Created at': 'ayer' }), shopRows('#3', { 'Created at': '2026-12-31 08:00:00 -0500' }), shopRows('#4', { Total: 'mucho' }),
    shopRows('#5', { 'Total': '0.00', 'Lineitem price': '0.00' }), shopRows('#6', { 'Lineitem quantity': 'dos' }), shopRows('#7', { 'Lineitem name': '' }), shopRows('', {}), shopRows('#8'),
  );
  expect(orders.map(({ number }) => number)).toEqual(['8']);
  expect([foreign, total]).toEqual([1, 9]);
  expect(problems).toEqual([
    { at: 3, what: 'import.wrong.day' }, { at: 4, what: 'import.wrong.future' }, { at: 5, what: 'import.wrong.amount' }, { at: 6, what: 'import.wrong.free' }, { at: 7, what: 'import.wrong.units' },
    { at: 8, what: 'import.wrong.product' }, { at: 9, what: 'import.wrong.number' },
  ]);
});
