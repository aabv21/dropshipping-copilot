import { moveDay } from '../days.ts';
import type { OrderState } from '../kpis.ts';
import { split } from './split.ts';

/** `product` is the id that Shopify gives it, or its title when it has no page of its own. */
export interface ShopLine { product: string; title: string; units: number; amount: number }
export interface ShopOrder {
  id: string;
  /** Its place in the row of orders. `name` is what the person sees, which a store can write its own way. */
  number: number; name: string;
  day: string; updated: string; currency: string; state: OrderState; stateDay: string; lines: ShopLine[];
}
export type Read = { is: 'order'; order: ShopOrder } | { is: 'no_sale'; number: number } | { is: 'nothing' };

const MOST_LINES = 500;
const MOST_UNITS = 10_000;
const MOST_MINOR = 1_000_000_000_000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const listOf = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);

/** One line with no control characters. Cut by letters, because half an emoji is a text that the database refuses. */
export const lineOfText = (value: unknown, most: number) => (typeof value === 'string' ? Array.from(value.toWellFormed().replace(/[\s\p{Cc}]+/gu, ' ').trim()).slice(0, most).join('').trim() : '');

/** Shopify writes every amount with decimals, also in pesos, which have none. Its file does the same. */
export function pesos(value: unknown): number | null {
  const [whole = '', cents = '0', ...rest] = typeof value === 'string' ? value.split('.') : [];
  if (!/^\d{1,13}$/.test(whole) || !/^\d{1,2}$/.test(cents) || rest.length > 0) return null;
  const minor = Math.round(Number(value));
  return minor <= MOST_MINOR ? minor : null;
}

/** The day in the store, which is the one its owner sees there: not the one in Greenwich. */
function dayOf(value: unknown): string | null {
  const day = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value)) ? value.slice(0, 10) : null;
  return day !== null && !Number.isNaN(Date.parse(day)) && moveDay(day, 0) === day ? day : null;
}

const countOf = (value: unknown, least: number, most: number) => (typeof value === 'number' && Number.isInteger(value) && value >= least && value <= most ? value : null);
const idOf = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : null);

/** The products of the order, with the total shared by what each one costs after its discount. Null when something isn't understood. */
function linesOf(items: unknown, total: number): ShopLine[] | null {
  if (!Array.isArray(items) || items.length === 0 || items.length > MOST_LINES) return null;
  const read = items.map((item: unknown) => {
    if (!isObject(item)) return null;
    const [title, price, quantity] = [lineOfText(item['title'], 120), pesos(item['price']), countOf(item['quantity'], 0, MOST_UNITS)];
    if (title === '' || price === null || quantity === null) return null;
    const left = countOf(item['current_quantity'], 0, MOST_UNITS) ?? quantity;
    const off = listOf(item['discount_allocations']).reduce((sum, { amount }) => sum + (pesos(amount) ?? 0), 0);
    const weight = (units: number) => (quantity === 0 ? 0 : Math.max(0, price * quantity - off) * units / quantity);
    return { product: idOf(item['product_id']) ?? title.toLowerCase(), title, quantity, left, weight };
  });
  if (!read.every((line) => line !== null)) return null;
  // When everything was given back nothing is left, but the order still was of something.
  const isEmpty = read.every(({ left }) => left === 0);
  const found = new Map<string, { title: string; units: number; weight: number }>();
  for (const { product, title, quantity, left, weight } of read) {
    const units = isEmpty ? quantity : left;
    if (units === 0) continue;
    const before = found.get(product);
    found.set(product, { title: before?.title ?? title, units: (before?.units ?? 0) + units, weight: (before?.weight ?? 0) + weight(units) });
  }
  const parts = [...found];
  if (parts.some(([, { units }]) => units > MOST_UNITS)) return null;
  const amounts = split(total, parts.map(([, { weight }]) => weight));
  // A gift brings nothing, and an order of nothing isn't a sale.
  const lines = parts.map(([product, { title, units }], index) => ({ product, title, units, amount: amounts[index] ?? 0 })).filter(({ amount }) => amount > 0);
  return lines.length === 0 ? null : lines;
}

/**
 * Where the order is. "Paid" says nothing: with cash on delivery it is pending all the way, and with a card it is paid before leaving. Only
 * the carrier can say that it arrived, and few in Colombia tell Shopify, so most are told by the person or by the file of the supplier.
 */
function stateOf(body: Record<string, unknown>, day: string): { state: OrderState; stateDay: string } {
  const at = (state: OrderState, days: readonly (string | null)[], last: boolean) => {
    const known = days.filter((one) => one !== null).sort();
    const found = (last ? known.at(-1) : known[0]) ?? dayOf(body['updated_at']) ?? day;
    return { state, stateDay: found > day ? found : day };
  };
  const sent = listOf(body['fulfillments']).filter(({ status }) => status !== 'cancelled');
  const hasLeft = body['fulfillment_status'] === 'fulfilled' || body['fulfillment_status'] === 'partial';
  // After it left, it came back: with cash on delivery there is no money to return, so a parcel that nobody wanted to receive is cancelled.
  if (body['cancelled_at'] != null) return at(hasLeft ? 'returned' : 'cancelled', [dayOf(body['cancelled_at'])], true);
  // Nothing left to pay is the same, whoever took its products out.
  if (body['financial_status'] === 'refunded' || pesos(body['current_total_price']) === 0) return at(hasLeft ? 'returned' : 'cancelled', listOf(body['refunds']).map(({ created_at }) => dayOf(created_at)), true);
  if (!hasLeft) return { state: 'placed', stateDay: day };
  const arrived = body['fulfillment_status'] === 'fulfilled' && sent.length > 0 && sent.every(({ shipment_status }) => shipment_status === 'delivered');
  return arrived ? at('delivered', sent.map(({ updated_at }) => dayOf(updated_at)), true) : at('shipped', sent.map(({ created_at }) => dayOf(created_at)), false);
}

/**
 * An order as Shopify sends it, reduced to what the accounts need. Read field by field, and never copied whole: it also has the name,
 * phone and address of a customer, which the app must not keep.
 */
export function readOrder(body: unknown): Read {
  if (!isObject(body)) return { is: 'nothing' };
  const [id, number, name] = [idOf(body['id']), countOf(body['order_number'], 1, 2_147_483_647), lineOfText(body['name'], 40).replace(/^#/, '')];
  const [day, updated, currency] = [dayOf(body['created_at']), dayOf(body['updated_at']) === null ? null : new Date(String(body['updated_at'])).toISOString(), body['currency']];
  const [total, now] = [pesos(body['total_price']), pesos(body['current_total_price'] ?? body['total_price'])];
  // The example that Shopify sends to try a notice has an id that no real order has, so it is looked at first.
  if (number !== null && (body['test'] === true || total === 0)) return { is: 'no_sale', number };
  if (id === null || number === null || name === '' || Array.from(name).length > 30 || day === null || updated === null || total === null || now === null) return { is: 'nothing' };
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) return { is: 'nothing' };
  // What is left after giving part of it back. All of it back is told by the state, and the amount says what it was.
  const lines = linesOf(body['line_items'], now === 0 ? total : now);
  return lines === null ? { is: 'nothing' } : { is: 'order', order: { id, number, name, day, updated, currency, ...stateOf(body, day), lines } };
}
