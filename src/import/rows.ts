import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import { masked } from '../../supabase/functions/_shared/masked.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Field } from './columns.ts';
import { type Row, simple, type Table } from './table.ts';

/** Which number of 03/12/2026 is the day. */
export type DayOrder = 'dmy' | 'mdy';
export type Columns = ReadonlyMap<number, Field>;

export interface Answers {
  order: DayOrder;
  /** What each word of the file means: how an order goes, or what an expense was. */
  kinds: ReadonlyMap<string, OrderState | EntryType | 'skip'>;
  today: string;
}

/** `key` is what makes it the same one the next time the file comes. */
interface Found { at: number; key: string[]; amount: number; day: string; product: string }
export interface ImportOrder extends Found {
  units: number; state: OrderState; stateDay: string;
  /** Whether the file says the day it got there. If not, it is the day of the order. */
  knowsDay: boolean;
  shipping: number | null;
  /** The one that the shop gave it, which the file of a supplier may know too. */
  number: string | null;
  /** The one of the supplier, to find it there. */
  supplierNumber: string | null;
}
export interface ImportExpense extends Found { type: EntryType; note: string }
export interface Wrong { at: number; what: MessageKey }

/** Written as here, or as many programs do whatever the country: no text means two amounts at once. */
export const amountOf = (text: string) => parseAmount(text, 'COP', 'es') ?? parseAmount(text, 'COP', 'en');

const MONTHS = new Map([['ene', 1], ['jan', 1], ['feb', 2], ['mar', 3], ['abr', 4], ['apr', 4], ['may', 5], ['jun', 6], ['jul', 7], ['ago', 8], ['aug', 8], ['sep', 9], ['set', 9], ['oct', 10], ['nov', 11], ['dic', 12], ['dec', 12]]);
const NUMBERS = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/;

function realDay(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return year >= 2000 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
}

/** NOTE: the day as it is written, whatever its time zone. A report in another one would be a day off at night; none for people is. */
export function dayFrom(text: string, order: DayOrder): string | null {
  const [, year, month, day] = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/.exec(text) ?? [];
  if (year !== undefined) return realDay(Number(year), Number(month), Number(day));
  const [, first, second, last = ''] = NUMBERS.exec(text) ?? [];
  if (first !== undefined) {
    const [d, m] = order === 'dmy' ? [first, second] : [second, first];
    return realDay(Number(last.length === 2 ? `20${last}` : last), Number(m), Number(d));
  }
  const [, dayOfMonth, name = '', ofYear] = /^(\d{1,2}) (?:de )?([a-z]{3})[a-z]*(?: de| del)? (\d{4})\b/.exec(simple(text)) ?? [];
  return realDay(Number(ofYear), MONTHS.get(name) ?? 0, Number(dayOfMonth));
}

/** A cell of a row, by what its column is. Empty if there is no such column. */
export function readerOf(columns: Columns) {
  const places = new Map([...columns].map(([index, field]) => [field, index]));
  return (row: Row, field: Field) => row.cells[places.get(field) ?? -1] ?? '';
}

/** The table of the products has room for so much. */
export const productOf = (text: string) => Array.from(text).slice(0, 120).join('').trim();

/** Each different text once, with the first way it was written. */
export const each = (texts: readonly string[]) => [...texts.reduce((found, text) => (found.has(simple(text)) ? found : found.set(simple(text), text)), new Map<string, string>())];

/** What the file doesn't settle by itself. */
export function questionsOf({ rows }: Table, columns: Columns, kindField: 'state' | 'kind' = 'state') {
  const read = readerOf(columns);
  const days = rows.map((row) => read(row, 'day')).filter((text) => NUMBERS.test(text));
  const unclear = days.map((text) => ({ example: text, dmy: dayFrom(text, 'dmy'), mdy: dayFrom(text, 'mdy') }));
  const [asDmy, asMdy] = [unclear.some(({ mdy }) => mdy === null), unclear.some(({ dmy }) => dmy === null)];
  const doubt = unclear.find((one): one is { example: string; dmy: string; mdy: string } => one.dmy !== null && one.mdy !== null && one.dmy !== one.mdy);
  return {
    day: doubt === undefined || asDmy !== asMdy ? (asMdy && !asDmy ? 'mdy' as const : 'dmy' as const) : doubt,
    kinds: each(rows.map((row) => read(row, kindField))),
    products: each(rows.map((row) => productOf(read(row, 'product')))),
  };
}

/** The number of an order, without the "#" that some programs write and others don't. */
export function orderNumber(text: string): string | null {
  const number = text.replace(/^#/, '').trim();
  return number === '' || number.length > 30 ? null : number;
}

const LEFT: ReadonlySet<OrderState> = new Set(['shipped', 'delivered', 'returned']);

export function toOrders({ rows }: Table, columns: Columns, { order, kinds, today }: Answers) {
  const read = readerOf(columns);
  const orders: ImportOrder[] = [];
  const problems: Wrong[] = [];
  const numbers = new Set<string>();
  let [repeated, skipped] = [0, 0];
  for (const row of rows) {
    const state = kinds.get(simple(read(row, 'state'))) as OrderState | 'skip' | undefined;
    const [day, amount, cost] = [dayFrom(read(row, 'day'), order), amountOf(read(row, 'amount')), read(row, 'shipping')];
    const [shipping, count, number] = [cost === '' ? 0 : amountOf(cost), read(row, 'units'), read(row, 'number')];
    const units = count === '' ? 1 : /^\d{1,5}$/.test(count) ? Number(count) : 0;
    const refuse = (what: MessageKey) => { problems.push({ at: row.at, what }); };
    if (state === undefined || state === 'skip') skipped += 1;
    else if (day === null) refuse('import.wrong.day');
    else if (day > today) refuse('import.wrong.future');
    else if (amount === null || amount === 0) refuse('import.wrong.amount');
    else if (shipping === null) refuse('import.wrong.shipping');
    else if (units < 1 || units > 10_000) refuse('import.wrong.units');
    // One row for each product of an order, all with its total: adding them would count it several times.
    else if (number !== '' && numbers.has(`${number} ${day}`)) repeated += 1;
    else {
      numbers.add(`${number} ${day}`);
      const product = productOf(read(row, 'product'));
      const ended = dayFrom(read(row, 'ended'), order);
      const knowsDay = ended !== null && ended >= day && ended <= today;
      const shop = orderNumber(read(row, 'shop'));
      orders.push({
        at: row.at, product, units, amount, day, state, stateDay: knowsDay ? ended : day, knowsDay, shipping: LEFT.has(state) && shipping > 0 ? shipping : null, number: shop, supplierNumber: orderNumber(number),
        // Without a number, by what doesn't change between one report and the next.
        key: number === '' ? ['', day, simple(product), String(units), String(amount)] : [number, day],
      });
    }
  }
  return { orders, problems, repeated, skipped };
}

export function toExpenses({ rows }: Table, columns: Columns, { order, kinds, today }: Answers) {
  const read = readerOf(columns);
  const expenses: ImportExpense[] = [];
  const problems: Wrong[] = [];
  let skipped = 0;
  for (const row of rows) {
    const type = kinds.get(simple(read(row, 'kind'))) as EntryType | 'skip' | undefined;
    const [day, amount] = [dayFrom(read(row, 'day'), order), amountOf(read(row, 'amount'))];
    const refuse = (what: MessageKey) => { problems.push({ at: row.at, what }); };
    if (type === undefined || type === 'skip') skipped += 1;
    else if (day === null) refuse('import.wrong.day');
    else if (day > today) refuse('import.wrong.future');
    else if (amount === null || amount === 0) refuse('import.wrong.expense');
    else {
      const [product, note] = [productOf(read(row, 'product')), masked(read(row, 'note')).slice(0, 280).trim()];
      expenses.push({ at: row.at, key: [day, String(amount), simple(product), simple(note)], type, amount, day, product, note });
    }
  }
  return { expenses, problems, skipped };
}

/** The product of the app that a text of the file is about: written the same, or with one name inside the other. */
export function productLike<T extends { name: string }>(text: string, products: readonly T[]): { product: T; isSame: boolean } | null {
  const wanted = simple(text);
  const same = products.find(({ name }) => simple(name) === wanted);
  if (same !== undefined) return { product: same, isSame: true };
  const near = products.find(({ name }) => Math.min(wanted.length, simple(name).length) > 3 && (simple(name).includes(wanted) || wanted.includes(simple(name))));
  return near === undefined ? null : { product: near, isSame: false };
}

/** What bringing a row does: it is new, it changes one, it was already like that, or the app says something else and stays as it is. */
export type Done = 'saved' | 'moved' | 'kept' | 'stays';

/** What happens to a whole order, from what happens to each of its products: it is new only if all of it is. */
export function doneOf(parts: readonly Done[]): Done {
  if (parts.every((done) => done === 'saved')) return 'saved';
  if (parts.some((done) => done === 'saved' || done === 'moved')) return 'moved';
  return parts.includes('stays') ? 'stays' : 'kept';
}

/** Tells the new ones that look like one written by hand. `likes` is what two that are the same have in common, in every way it can be written. */
export function sortOut<T extends { done: Done; likes: readonly string[] }>(rows: readonly T[], byHand: readonly string[]) {
  const left = [...byHand];
  const found = { fresh: [] as T[], moved: [] as T[], had: [] as T[], stays: [] as T[], alike: [] as T[] };
  for (const row of rows) {
    const twin = row.done === 'saved' ? left.findIndex((like) => row.likes.includes(like)) : -1;
    if (twin !== -1) left.splice(twin, 1);
    found[twin !== -1 ? 'alike' : ({ saved: 'fresh', moved: 'moved', kept: 'had', stays: 'stays' } as const)[row.done]].push(row);
  }
  return found;
}
