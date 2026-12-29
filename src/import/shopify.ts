import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { pesos } from '../../supabase/functions/_shared/shop/order.ts';
import { split } from '../../supabase/functions/_shared/shop/split.ts';
import type { MessageKey } from '../i18n/index.ts';
import { dayFrom, each, type ImportOrder, productOf, orderNumber, type Wrong } from './rows.ts';
import { type Row, simple, type Table } from './table.ts';

/** The columns that no other file has. Shopify writes them in English in every country. */
export const isShopify = (headers: readonly string[]) => ['Name', 'Financial Status', 'Lineitem name'].every((name) => headers.includes(name));

/** Only the columns named here are read. The others say who bought it and where they live. */
type Column = 'Name' | 'Created at' | 'Currency' | 'Total' | 'Refunded Amount' | 'Financial Status' | 'Fulfillment Status' | 'Fulfilled at' | 'Cancelled at' | 'Lineitem name' | 'Lineitem price' | 'Lineitem quantity' | 'Lineitem discount';
function readerOf({ headers }: Table) {
  const places = new Map(headers.map((header, index) => [header, index]));
  return (row: Row, column: Column) => row.cells[places.get(column) ?? -1] ?? '';
}

/** The products of the file, once each. */
export const shopNames = (table: Table) => {
  const read = readerOf(table);
  return each(table.rows.map((row) => productOf(read(row, 'Lineitem name'))).filter((name) => name !== '')).map(([, name]) => name);
};

/** The rows of each order. All of them say its number, and only the first one says the rest. */
export function shopSales(table: Table): Row[][] {
  const read = readerOf(table);
  return [...table.rows.reduce((found, row) => {
    const name = read(row, 'Name');
    return found.set(name, [...(found.get(name) ?? []), row]);
  }, new Map<string, Row[]>()).values()];
}

/** The orders of the file that Shopify exports, one for each product of each order. */
export function readShopify(table: Table, today: string) {
  const read = readerOf(table);
  const orders: (ImportOrder & { number: string })[] = [];
  const problems: Wrong[] = [];
  const sales = shopSales(table);
  let [foreign, several] = [0, 0];
  for (const rows of sales) {
    const [first] = rows;
    if (first === undefined) continue;
    const refuse = (what: MessageKey) => { problems.push({ at: first.at, what }); };
    const dayOf = (column: Column) => dayFrom(read(first, column), 'dmy');
    const [number, day, total, refunded] = [orderNumber(read(first, 'Name')), dayOf('Created at'), pesos(read(first, 'Total')), pesos(read(first, 'Refunded Amount')) ?? 0];
    const parts = new Map<string, { at: number; product: string; units: number; weight: number }>();
    let [isWhole, isNamed] = [true, true];
    for (const row of rows) {
      const [product, count, price] = [productOf(read(row, 'Lineitem name')), read(row, 'Lineitem quantity'), pesos(read(row, 'Lineitem price'))];
      const units = /^\d{1,5}$/.test(count) ? Number(count) : 0;
      isWhole &&= units >= 1 && units <= 10_000 && price !== null;
      isNamed &&= product !== '';
      const before = parts.get(simple(product));
      parts.set(simple(product), {
        at: before?.at ?? row.at, product: before?.product ?? product, units: (before?.units ?? 0) + units,
        weight: (before?.weight ?? 0) + Math.max(0, (price ?? 0) * units - (pesos(read(row, 'Lineitem discount')) ?? 0)),
      });
    }
    if (number === null) refuse('import.wrong.number');
    else if (read(first, 'Currency') !== 'COP') foreign += 1;
    else if (day === null) refuse('import.wrong.day');
    else if (day > today) refuse('import.wrong.future');
    else if (total === null) refuse('import.wrong.amount');
    else if (total === 0) refuse('import.wrong.free');
    else if (!isWhole) refuse('import.wrong.units');
    else if (!isNamed) refuse('import.wrong.product');
    else {
      const hasLeft = ['fulfilled', 'partial'].includes(read(first, 'Fulfillment Status'));
      const isBack = read(first, 'Financial Status') === 'refunded';
      const [left, cancelled] = [dayOf('Fulfilled at'), dayOf('Cancelled at')];
      // It never says that one arrived: that is told by the person or by the file of the supplier.
      // The same as in what the shop tells by itself (_shared/shop/order.ts).
      const isOver = isBack || cancelled !== null;
      const state: OrderState = isOver ? (hasLeft ? 'returned' : 'cancelled') : hasLeft ? 'shipped' : 'placed';
      const said = cancelled ?? left;
      const stateDay = state === 'placed' || said === null || said < day || said > today ? day : said;
      const amounts = split(isBack || refunded >= total ? total : total - refunded, [...parts.values()].map(({ weight }) => weight));
      const found = [...parts].map(([name, { at, product, units }], index) => ({
        at, product, units, amount: amounts[index] ?? 0, day, state, stateDay, shipping: null, number, supplierNumber: null, key: ['shop', number, day, name],
        // Of one whose money was given back it only says when it left.
        knowsDay: state !== 'placed' && (state === 'returned' ? cancelled : said) !== null,
      })).filter(({ amount }) => amount > 0);
      if (found.length > 1) several += 1;
      orders.push(...found);
    }
  }
  return { orders, problems, foreign, several, total: sales.length };
}
