import { afterAll, beforeAll, expect, test } from 'vitest';

import { kpis } from '../supabase/functions/_shared/kpis.ts';
import { ENTRY_TYPES, type EntryType, toMain } from '../supabase/functions/_shared/ledger.ts';
import { removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

type Person = Awaited<ReturnType<typeof signedIn>>['person'];
let ana: Person;
let leo: Person;

beforeAll(async () => {
  [{ person: ana }, { person: leo }] = await Promise.all([signedIn(), signedIn()]);
});

const newId = () => crypto.randomUUID();
const uuids = (count: number) => Array.from({ length: count }, newId);

async function product(person: Person) {
  const id = newId();
  await person.from('products').insert({ id, name: `Product ${id}` }).throwOnError();
  return id;
}

async function order(person: Person, amount = 89_900) {
  const id = newId();
  await person.rpc('save_order', { p_id: id, p_product: await product(person), p_units: 1, p_amount: amount, p_placed_on: '2025-06-01' }).throwOnError();
  return id;
}

const rows = async (person: Person, column: 'order_id' | 'id' | 'reverses' | 'replaces', id: string) =>
  (await person.from('ledger_entries').select('id, type, day, main_minor, reverses').eq(column, id).throwOnError()).data;

test('ten "delivered" at the same time leave one sale', async () => {
  const id = await order(ana);
  const answers = await Promise.all(uuids(10).map(() => ana.rpc('set_order_state', { p_order_id: id, p_state: 'delivered', p_day: '2025-06-05' })));
  expect(answers.map(({ error }) => error)).toEqual(Array.from({ length: 10 }, () => null));
  expect(await rows(ana, 'order_id', id)).toMatchObject([{ type: 'sale', main_minor: 89_900 }]);
});

test('devices that disagree about an order leave the ledger as the order ended', async () => {
  const id = await order(ana);
  const states = ['delivered', 'shipped', 'returned', 'delivered', 'cancelled', 'returned'];
  await Promise.all(states.map((state) => ana.rpc('set_order_state', { p_order_id: id, p_state: state, p_day: '2025-06-05' }).throwOnError()));
  const { data } = await ana.from('orders').select('delivered_on, returned_on').eq('id', id).single().throwOnError();
  const written = await rows(ana, 'order_id', id);
  const total = (type: string) => written.reduce((sum, row) => (row.type === type ? sum + row.main_minor : sum), 0);
  expect(total('sale')).toBe(data.delivered_on === null ? 0 : 89_900);
  expect(total('refund')).toBe(data.delivered_on === null || data.returned_on === null ? 0 : 89_900);
});

// Thirty at a time, because two that meet at the same instant are rare one by one.
test('the same entry sent five times at once is one entry, and nobody is told it failed', async () => {
  const ids = uuids(30);
  const send = (id: string) => ana.rpc('add_entry', { p_id: id, p_type: 'tool', p_day: '2025-06-01', p_amount: 95_000, p_currency: 'COP' });
  const answers = await Promise.all(ids.flatMap((id) => [send(id), send(id), send(id), send(id), send(id)]));
  expect(answers.flatMap(({ error }) => error ?? [])).toEqual([]);
  const { data } = await ana.from('ledger_entries').select('id').in('id', ids).throwOnError();
  expect(data.map(({ id }) => id).sort()).toEqual(ids.sort());
});

test('the same sale sent five times at once is one order with one sale', async () => {
  const ids = uuids(30);
  const p_product = await product(ana);
  const send = (id: string) => ana.rpc('save_order', { p_id: id, p_product, p_units: 1, p_amount: 89_900, p_placed_on: '2025-06-01', p_state: 'delivered', p_state_day: '2025-06-05' });
  const answers = await Promise.all(ids.flatMap((id) => [send(id), send(id), send(id), send(id), send(id)]));
  expect(answers.flatMap(({ error }) => error ?? [])).toEqual([]);
  const { data } = await ana.from('ledger_entries').select('order_id').in('order_id', ids).throwOnError();
  expect(data.map(({ order_id }) => order_id).sort()).toEqual(ids.sort());
});

test('two corrections at once: one is saved, and the other is told', async () => {
  const id = newId();
  await ana.rpc('add_entry', { p_id: id, p_type: 'tool', p_day: '2025-06-01', p_amount: 95_000, p_currency: 'COP' }).throwOnError();
  const correct = (amount: number) => ana.rpc('correct_entry', { p_entry_id: id, p_id: newId(), p_type: 'tool', p_day: '2025-06-01', p_amount: amount, p_currency: 'COP' });
  const answers = await Promise.all([correct(59_000), correct(60_000)]);
  expect(answers.map(({ error }) => error?.message ?? 'saved').sort()).toEqual(['already_corrected', 'saved']);
  expect(await rows(ana, 'reverses', id)).toHaveLength(1);
  expect(await rows(ana, 'replaces', id)).toHaveLength(1);
});

test('nothing of one person can be seen, used or changed by another', async () => {
  const id = await order(ana);
  await ana.rpc('set_order_state', { p_order_id: id, p_state: 'delivered', p_day: '2025-06-05' }).throwOnError();
  const { data: mine } = await ana.from('orders').select('product_id').eq('id', id).single().throwOnError();
  const [sale] = await rows(ana, 'order_id', id);

  for (const table of ['products', 'orders', 'ledger_entries', 'time_entries'] as const) expect((await leo.from(table).select('id')).data).toEqual([]);
  expect((await leo.rpc('set_order_state', { p_order_id: id, p_state: 'cancelled', p_day: '2025-06-06' })).error).toMatchObject({ message: 'not_found' });
  expect((await leo.rpc('correct_entry', { p_entry_id: sale?.id ?? '' })).error).toMatchObject({ message: 'not_found' });
  expect((await leo.rpc('save_order', { p_id: newId(), p_product: mine.product_id, p_units: 1, p_amount: 1, p_placed_on: '2025-06-01' })).error).toMatchObject({ code: '23503' });
  expect((await leo.from('time_entries').insert({ id: newId(), product_id: mine.product_id, day: '2025-06-01', minutes: 5 })).error).toMatchObject({ code: '23503' });
  expect((await leo.rpc('add_entry', { p_id: newId(), p_type: 'shipping', p_day: '2025-06-01', p_amount: 1, p_currency: 'COP', p_order: id })).error).toMatchObject({ message: 'not_found' });
});

test('every type the app offers is accepted, and the app adds up what the database adds up', async () => {
  const period = { from: '2025-07-01', to: '2025-07-31' };
  const amounts = [1, 7, 1_234_567, 99_999, 333];
  const rates = [3472.7, 3450, 4123.456789];
  let sent = 0;
  for (const type of ENTRY_TYPES.filter((each) => each !== 'sale')) {
    const [amount, rate] = [amounts[sent % amounts.length] ?? 1, rates[sent % rates.length] ?? 1];
    const id = newId();
    const dollars = sent % 2 === 0;
    await ana.rpc('add_entry', { p_id: id, p_type: type, p_day: '2025-07-15', p_amount: amount, ...(dollars ? { p_currency: 'USD', p_rate: rate } : { p_currency: 'COP' }) }).throwOnError();
    const [saved] = await rows(ana, 'id', id);
    expect(saved?.main_minor).toBe(toMain({ minor: amount, currency: dollars ? 'USD' : 'COP' }, rate));
    sent += 1;
  }
  const sold = await order(ana, 1_000_000);
  await ana.rpc('set_order_state', { p_order_id: sold, p_state: 'delivered', p_day: '2025-07-31' }).throwOnError();

  const { data } = await ana.from('ledger_entries').select('type, day, main_minor, order_id').gte('day', period.from).lte('day', period.to).throwOnError();
  const income = new Set(['sale', 'other_income']);
  const expected = data.reduce((sum, row) => sum + (income.has(row.type) ? row.main_minor : -row.main_minor), 0);
  const entries = data.map((row) => ({ ...row, type: row.type as EntryType }));
  expect(entries).toHaveLength(ENTRY_TYPES.length);
  expect(kpis({ entries, orders: [], time: [], period }).kept).toBe(expected);
});
