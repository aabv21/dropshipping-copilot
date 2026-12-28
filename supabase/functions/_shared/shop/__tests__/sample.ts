import { createHmac } from 'node:crypto';

/**
 * A made-up order, written as Shopify writes it. What is known of the customer is there on purpose: the tests look for it afterwards.
 * Field names from https://shopify.dev/docs/api/admin-rest/latest/resources/order, read on 2026-12-24.
 */
export const PRIVATE = ['Laura', 'Gomez', 'laura@example.com', '3000000000', 'Calle 1 # 2-3', 'Barranquilla', 'dejar en la porteria', '203.0.113.7', 'vip'];

export const lineOf = (product_id: number | null, title: string, price: string, quantity = 1, more: Record<string, unknown> = {}) =>
  ({ id: (product_id ?? 0) + 1, product_id, title, name: `${title} - Blanca`, price, quantity, current_quantity: quantity, discount_allocations: [], ...more });

export const LAMP_LINE = lineOf(77, 'Lámpara de luna', '99900.00');
export const ROLLER_LINE = lineOf(88, 'Rodillo quitapelos', '39900.00');

export const shopOrder = (more: Record<string, unknown> = {}) => ({
  id: 5_500_001_041, name: '#1041', order_number: 1041, created_at: '2027-01-05T23:40:00-05:00', updated_at: '2027-01-05T23:40:02-05:00',
  currency: 'COP', total_price: '99900.00', current_total_price: '99900.00', financial_status: 'pending', fulfillment_status: null, cancelled_at: null, test: false,
  email: 'laura@example.com', phone: '3000000000', note: 'dejar en la porteria', tags: 'vip', browser_ip: '203.0.113.7', note_attributes: [{ name: 'barrio', value: 'Barranquilla' }],
  customer: { first_name: 'Laura', last_name: 'Gomez', email: 'laura@example.com' },
  shipping_address: { name: 'Laura Gomez', address1: 'Calle 1 # 2-3', city: 'Barranquilla', phone: '3000000000' },
  billing_address: { name: 'Laura Gomez', address1: 'Calle 1 # 2-3', city: 'Barranquilla' },
  line_items: [LAMP_LINE], fulfillments: [], refunds: [], ...more,
});

/** It left the store on a day, and what the carrier says of it since. */
export const fulfillment = (created_at: string, shipment_status: string | null = null, updated_at = created_at) => ({ id: 1, status: 'success', created_at, updated_at, shipment_status });

/** A store that doesn't exist. */
export const SHOP = 'a-shop.myshopify.com';
export const signatureOf = (body: string, key: string) => createHmac('sha256', key).update(body).digest('base64');

/** What Shopify sends when an order is made or changes. `url` is where the function is served, without the address. */
export function signedNotice(url: string, address: string, key: string, topic: 'orders/create' | 'orders/updated', order: unknown) {
  const body = JSON.stringify(order);
  return new Request(`${url}/shopify/${address}`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-shopify-topic': topic, 'x-shopify-shop-domain': SHOP, 'x-shopify-hmac-sha256': signatureOf(body, key) } });
}
