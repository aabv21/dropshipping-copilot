import { expect, test } from 'vitest';

import { readOrder } from '../order.ts';
import { fulfillment, LAMP_LINE, lineOf, PRIVATE, ROLLER_LINE, shopOrder } from './sample.ts';

const read = (more: Record<string, unknown> = {}) => {
  const found = readOrder(shopOrder(more));
  if (found.is !== 'order') throw new Error(`it is ${found.is}`);
  return found.order;
};
const state = (more: Record<string, unknown>) => { const { state: now, stateDay } = read(more); return `${now} ${stateDay}`; };

test('what the app keeps of an order', () => {
  expect(readOrder(shopOrder())).toEqual({ is: 'order', order: {
    id: '5500001041', number: 1041, name: '1041', day: '2027-01-05', updated: '2027-01-06T04:40:02.000Z', currency: 'COP', state: 'placed', stateDay: '2027-01-05',
    lines: [{ product: '77', title: 'Lámpara de luna', units: 1, amount: 99_900 }],
  } });
});

test('nothing of the customer is in it', () => {
  const text = JSON.stringify(readOrder(shopOrder({ fulfillments: [fulfillment('2027-01-06T09:00:00-05:00')], line_items: [LAMP_LINE, ROLLER_LINE] })));
  expect(PRIVATE.filter((word) => text.includes(word))).toEqual([]);
});

test('where the order is', () => {
  // Paid isn't arrived, and with cash on delivery it is pending all the way.
  for (const financial_status of ['pending', 'authorized', 'paid', 'partially_paid']) expect(state({ financial_status })).toBe('placed 2027-01-05');
  const left = [fulfillment('2027-01-07T08:00:00-05:00'), fulfillment('2027-01-06T09:00:00-05:00')];
  expect(state({ fulfillment_status: 'fulfilled', financial_status: 'paid', fulfillments: left })).toBe('shipped 2027-01-06');
  expect(state({ fulfillment_status: 'partial', fulfillments: left })).toBe('shipped 2027-01-06');
  expect(state({ fulfillment_status: 'fulfilled', fulfillments: [fulfillment('2027-01-06T09:00:00-05:00', 'failure')] })).toBe('shipped 2027-01-06');
  // One that the store cancelled never left.
  expect(state({ fulfillment_status: null, fulfillments: [{ ...fulfillment('2027-01-06T09:00:00-05:00'), status: 'cancelled' }] })).toBe('placed 2027-01-05');
  const came = fulfillment('2027-01-06T09:00:00-05:00', 'delivered', '2027-01-09T18:00:00-05:00');
  expect(state({ fulfillment_status: 'fulfilled', fulfillments: [came] })).toBe('delivered 2027-01-09');
  expect(state({ fulfillment_status: 'fulfilled', fulfillments: [came, fulfillment('2027-01-06T09:00:00-05:00', 'in_transit')] })).toBe('shipped 2027-01-06');
  expect(state({ cancelled_at: '2027-01-08T10:00:00-05:00', cancel_reason: 'customer' })).toBe('cancelled 2027-01-08');
  // With cash on delivery there is no money to give back, so the store cancels a parcel that nobody wanted to receive.
  for (const fulfillment_status of ['fulfilled', 'partial']) expect(state({ cancelled_at: '2027-01-12T10:00:00-05:00', fulfillment_status, fulfillments: left })).toBe('returned 2027-01-12');
});

test('money given back in full: it came back if it had left, and was cancelled if not', () => {
  const refunds = [{ created_at: '2027-01-12T10:00:00-05:00' }, { created_at: '2027-01-11T10:00:00-05:00' }];
  const gone = { financial_status: 'refunded', current_total_price: '0.00', refunds, line_items: [{ ...LAMP_LINE, current_quantity: 0 }] };
  expect(state({ ...gone, fulfillment_status: 'fulfilled', fulfillments: [fulfillment('2027-01-06T09:00:00-05:00')] })).toBe('returned 2027-01-12');
  expect(state(gone)).toBe('cancelled 2027-01-12');
  // The same when its products were taken out one by one.
  expect(state({ ...gone, financial_status: 'pending', refunds: [], updated_at: '2027-01-13T10:00:00-05:00' })).toBe('cancelled 2027-01-13');
  // It still says what it was, or the order would be one of nothing.
  expect(read(gone).lines).toEqual([{ product: '77', title: 'Lámpara de luna', units: 1, amount: 99_900 }]);
  // Part of it only lowers the amount.
  expect(read({ financial_status: 'partially_refunded', current_total_price: '79900.00', refunds }).lines[0]?.amount).toBe(79_900);
});

test('the total is shared among its products', () => {
  const both = { total_price: '151800.00', current_total_price: '151800.00', line_items: [LAMP_LINE, ROLLER_LINE] };
  expect(read(both).lines.map(({ title, amount }) => [title, amount])).toEqual([['Lámpara de luna', 108_475], ['Rodillo quitapelos', 43_325]]);
  // Two colors of the same one are one product.
  const colors = { total_price: '299700.00', current_total_price: '299700.00', line_items: [LAMP_LINE, lineOf(77, 'Lámpara de luna', '99900.00', 2)] };
  expect(read(colors).lines).toEqual([{ product: '77', title: 'Lámpara de luna', units: 3, amount: 299_700 }]);
  // One that was taken out of the order is out, and a gift brings nothing.
  expect(read({ line_items: [LAMP_LINE, { ...ROLLER_LINE, current_quantity: 0 }, lineOf(99, 'Regalo', '0.00')] }).lines).toEqual([{ product: '77', title: 'Lámpara de luna', units: 1, amount: 99_900 }]);
  // The discount goes to the one that has it.
  const off = { total_price: '99800.00', current_total_price: '99800.00', line_items: [{ ...LAMP_LINE, discount_allocations: [{ amount: '30000.00' }, { amount: '10000.00' }] }, ROLLER_LINE] };
  expect(read(off).lines.map(({ amount }) => amount)).toEqual([59_900, 39_900]);
});

test('a product with no page of its own goes by its name', () => {
  expect(read({ line_items: [lineOf(null, '  Lámpara   de luna ', '99900.00')] }).lines[0]).toMatchObject({ product: 'lámpara de luna', title: 'Lámpara de luna' });
  expect(read({ line_items: [lineOf(5, 'x'.repeat(300), '99900.00')] }).lines[0]?.title).toHaveLength(120);
});

test('numbers and names as each store writes them', () => {
  expect(read({ name: 'CO-1001-A', order_number: 1001 })).toMatchObject({ name: 'CO-1001-A', number: 1001 });
  expect(read({ currency: 'USD', total_price: '25.50', current_total_price: '25.50' })).toMatchObject({ currency: 'USD', lines: [{ amount: 26 }] });
});

test('what isn\'t a sale only has a number', () => {
  expect(readOrder(shopOrder({ test: true }))).toEqual({ is: 'no_sale', number: 1041 });
  // As Shopify's own example comes: https://shopify.dev/docs/api/webhooks/latest?accordionItem=webhooks-orders-create
  expect(readOrder(shopOrder({ id: 820_982_911_946_154_508, name: '#9999', order_number: 1234, test: true }))).toEqual({ is: 'no_sale', number: 1234 });
  expect(readOrder(shopOrder({ total_price: '0.00', current_total_price: '0.00' }))).toEqual({ is: 'no_sale', number: 1041 });
});

test('anything else is nothing', () => {
  const many = Array.from({ length: 5_000 }, () => LAMP_LINE);
  const wrong: unknown[] = [
    null, 7, 'order', [], [shopOrder()], {}, { id: 1 }, shopOrder({ id: '1; drop' }), shopOrder({ name: 'x'.repeat(31) }), shopOrder({ name: '' }), shopOrder({ order_number: -3 }), shopOrder({ order_number: 1.5 }),
    shopOrder({ created_at: 'ayer' }), shopOrder({ created_at: '2027-02-31T10:00:00-05:00' }), shopOrder({ updated_at: null }), shopOrder({ line_items: [] }), shopOrder({ line_items: many }), shopOrder({ line_items: 'none' }),
    shopOrder({ line_items: [lineOf(77, 'Lámpara', '-99900.00')] }), shopOrder({ line_items: [lineOf(77, 'Lámpara', '1e9')] }), shopOrder({ line_items: [lineOf(77, 'Lámpara', '99900.00', -1)] }), shopOrder({ line_items: [lineOf(77, ' ', '99900.00')] }),
    shopOrder({ total_price: 'NaN', current_total_price: 'NaN' }), shopOrder({ total_price: '99999999999999.00', current_total_price: '99999999999999.00' }), shopOrder({ currency: 'pesos' }),
  ];
  expect(wrong.map((body) => readOrder(body).is).filter((is) => is !== 'nothing')).toEqual([]);
});
