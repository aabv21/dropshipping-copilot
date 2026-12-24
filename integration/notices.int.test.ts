import { afterAll, expect, test } from 'vitest';

import type { OrderState } from '../supabase/functions/_shared/kpis.ts';
import { phase, testFigures, type TestOrder } from '../supabase/functions/_shared/outcome.ts';
import { admin, removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

const ago = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));
const COSTS = { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true };

test('the database and the app agree on which tests have a result', async () => {
  const { person, id: user_id } = await signedIn();
  // Around the nine of every ten and the thirty days, with cancelled orders, some from after it stopped, and a second test of the same product.
  const cases = [
    { closed: 9, open: 1, stopped: 5 }, { closed: 8, open: 1, stopped: 5 }, { closed: 17, open: 3, stopped: 5 }, { closed: 18, open: 2, stopped: 5 }, { closed: 0, open: 0, stopped: 5 },
    { closed: 0, open: 1, stopped: 29 }, { closed: 0, open: 1, stopped: 30 }, { closed: 1, open: 0, stopped: 0 }, { closed: 1, open: 0, stopped: 1 }, { closed: 9, open: 1, cancelled: 6, after: 8, stopped: 9 },
    { closed: 5, open: 0, again: 5, stopped: 9 },
  ];
  const products = cases.map((_one, index) => ({ id: crypto.randomUUID(), user_id, name: `Product ${String(index)}` }));
  const orders: (TestOrder & { user_id: string; shipped_on: string | null; delivered_on: string | null; returned_on: string | null; cancelled_on: string | null })[] = [];
  const tests = cases.flatMap(({ closed, open, cancelled = 0, after = 0, again = 0, stopped }, index) => {
    const product_id = products[index]?.id ?? '';
    const add = (count: number, state: OrderState, day: number) => {
      for (let one = 0; one < count; one += 1) {
        orders.push({
          id: crypto.randomUUID(), user_id, product_id, units: 1, amount_minor: 50_000, state, placed_on: ago(day), shipped_on: state === 'cancelled' ? null : ago(day),
          delivered_on: state === 'delivered' ? ago(day) : null, returned_on: null, cancelled_on: state === 'cancelled' ? ago(day) : null,
        });
      }
    };
    add(closed, 'delivered', stopped + 3);
    add(open, 'shipped', stopped + 2);
    add(cancelled, 'cancelled', stopped + 2);
    add(after, 'shipped', stopped - 1);
    // On the last day of the first test, when the second one began.
    add(again, 'shipped', stopped);
    const row = (from: number, to: number | null) => ({ id: crypto.randomUUID(), user_id, product_id, loss_limit: 210_000, daily: 35_000, started_on: ago(from), stopped_on: to === null ? null : ago(to), verdict: 'test', snapshot: {} });
    return [row(stopped + 4, stopped), ...(again > 0 ? [row(stopped, null)] : [])];
  });
  await admin.from('products').insert(products).throwOnError();
  await admin.from('product_tests').insert(tests).throwOnError();
  await admin.from('orders').insert(orders).throwOnError();

  const today = ago(0);
  const known = tests.filter(({ stopped_on }) => stopped_on !== null && stopped_on < today)
    .filter((one) => phase({ ...one, own_budget: null }, testFigures({ ...one, own_budget: null }, { entries: [], orders, costs: COSTS, tests: tests.map((other) => ({ ...other, own_budget: null })) }), today) === 'finished');
  const { data } = await person.rpc('read_notices').throwOnError();
  const said = data.filter(({ kind }) => kind === 'done').map(({ test_id }) => test_id);
  expect(said.sort()).toEqual(known.map(({ id }) => id).sort());
  expect(known.length).toBeGreaterThan(4);
  expect(known.length).toBeLessThan(cases.length);
});

test('devices that ask at the same time are told the same, once', async () => {
  const { person, id: user_id } = await signedIn();
  const product_id = crypto.randomUUID();
  await admin.from('products').insert({ id: product_id, user_id, name: 'Lamp' }).throwOnError();
  await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id, loss_limit: 100_000, daily: 50_000, started_on: ago(4), verdict: 'test', snapshot: {} }).throwOnError();
  const answers = await Promise.all(Array.from({ length: 8 }, () => person.rpc('read_notices')));
  expect(answers.map(({ error }) => error)).toEqual(Array.from({ length: 8 }, () => null));
  const { data } = await person.from('notices').select('kind, n, guessed').throwOnError();
  expect(data).toEqual([{ kind: 'limit', n: 100, guessed: true }]);
});
