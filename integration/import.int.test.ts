import { afterAll, beforeAll, expect, test } from 'vitest';

import { withIds } from '../src/import/ids.ts';
import { removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

let ana: Awaited<ReturnType<typeof signedIn>>['person'];
let leo: typeof ana;
let product: string;

beforeAll(async () => {
  [{ person: ana }, { person: leo }] = await Promise.all([signedIn(), signedIn()]);
  product = crypto.randomUUID();
  await ana.from('products').insert({ id: product, name: 'Rodillo quitapelos' }).throwOnError();
});

const file = async (name: string, state: string) => (await withIds('order', Array.from({ length: 200 }, (_, index) => ({ key: [`${name}-${String(index)}`, '2025-12-03'] }))))
  .map(({ id }) => ({ id, product, units: 1, amount: 59_900, day: '2025-12-03', state, state_day: '2025-12-03', shipping: 14_500 }));
const doneBy = (answer: { data: { done: string }[] | null }) => [...new Set(answer.data?.map(({ done }) => done))];
const count = async (table: 'orders' | 'ledger_entries', person = ana) => (await person.from(table).select('id', { count: 'exact', head: true }).throwOnError()).count;

test('the same file from two devices at once enters once, and a later one moves it once', async () => {
  const rows = await file('a', 'shipped');
  // One of them in another order, as another program may write it: they must not wait for each other forever.
  const both = await Promise.all([ana.rpc('import_orders', { p_orders: rows }), ana.rpc('import_orders', { p_orders: rows.toReversed() })]);
  expect(both.map(({ error }) => error)).toEqual([null, null]);
  expect(both.map(doneBy).sort()).toEqual([['kept'], ['saved']]);
  expect([await count('orders'), await count('ledger_entries')]).toEqual([200, 200]);

  const later = rows.map((row) => ({ ...row, state: 'delivered', state_day: '2025-12-08' }));
  const moved = await Promise.all([ana.rpc('import_orders', { p_orders: later }), ana.rpc('import_orders', { p_orders: later })]);
  expect(moved.map(doneBy).sort()).toEqual([['kept'], ['moved']]);
  // One sale and one shipping each.
  expect([await count('orders'), await count('ledger_entries')]).toEqual([200, 400]);
});

test('two people with the same report don\'t touch each other', async () => {
  const mine = crypto.randomUUID();
  await leo.from('products').insert({ id: mine, name: 'Rodillo quitapelos' }).throwOnError();
  const rows = await file('b', 'delivered');
  await ana.rpc('import_orders', { p_orders: rows }).throwOnError();
  expect((await leo.rpc('import_orders', { p_orders: rows })).error?.code).toBe('23503');
  expect(doneBy(await leo.rpc('import_orders', { p_orders: rows.map((row) => ({ ...row, product: mine })) }))).toEqual(['saved']);
  expect(await count('orders', leo)).toBe(200);
});
