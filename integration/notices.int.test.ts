import { afterAll, expect, test } from 'vitest';

import type { OrderState } from '../supabase/functions/_shared/kpis.ts';
import { mayHaveSpent, pendingEntries, phase, type TestEntry, testFigures, type TestOrder } from '../supabase/functions/_shared/outcome.ts';
import { admin, removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

const ago = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));
const COSTS = { price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true };

const REST = { own_budget: null, ads_complete_to: null };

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
          delivered_on: state === 'delivered' ? ago(day) : null, returned_on: null, campaign_id: null, ad_number: null, cancelled_on: state === 'cancelled' ? ago(day) : null,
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
    .filter((one) => phase({ ...one, ...REST }, testFigures({ ...one, ...REST }, { entries: [], orders, costs: COSTS, today, tests: tests.map((other) => ({ ...other, ...REST })) }), today) === 'finished');
  const { data } = await person.rpc('read_notices').throwOnError();
  const said = data.filter(({ kind }) => kind === 'done').map(({ test_id }) => test_id);
  expect(said.sort()).toEqual(known.map(({ id }) => id).sort());
  expect(known.length).toBeGreaterThan(4);
  expect(known.length).toBeLessThan(cases.length);
});

test('the database and the app agree on how much of its limit a running test may have reached', async () => {
  const { person, id: user_id } = await signedIn();
  // How many days ago it began, those with ads written, up to when they said that all is written, one amount corrected to nothing,
  // and those that only Meta has told.
  const cases: { began: number; days: number[]; complete?: number; undone?: number; meta?: number[] }[] = [
    { began: 0, days: [] }, { began: 4, days: [] }, { began: 5, days: [] }, { began: 4, days: [0] }, { began: 6, days: [6, 5] }, { began: 6, days: [6, 5, 4, 3, 2, 1] },
    { began: 9, days: [9], complete: 3 }, { began: 9, days: [9], complete: 5 }, { began: 9, days: [2], complete: 5 }, { began: 9, days: [9, 1], complete: 1 }, { began: 5, days: [4], undone: 4 }, { began: 6, days: [4, 4, 4, 4] },
    { began: 0, days: [], meta: [0, 0, 0, 0] }, { began: 4, days: [4, 3, 2, 1], meta: [0] }, { began: 4, days: [4, 3, 2], meta: [1, 0] }, { began: 4, days: [4, 3, 2, 1, 0], meta: [0] }, { began: 5, days: [5], meta: [0] },
    // Yesterday with nothing written: Meta hasn't closed it yet, and with no Meta it may be one they forgot.
    { began: 3, days: [3, 2], meta: [0] }, { began: 3, days: [3, 2, 0] },
  ];
  const products = cases.map((_one, index) => ({ id: crypto.randomUUID(), user_id, name: `Product ${String(index)}` }));
  const tests = cases.map(({ began, complete }, index) => ({
    id: crypto.randomUUID(), user_id, product_id: products[index]?.id ?? '', loss_limit: 200_000, daily: 40_000, started_on: ago(began), stopped_on: null, own_budget: null,
    ads_complete_to: complete === undefined ? null : ago(complete), verdict: 'test', snapshot: {},
  }));
  const entries = cases.flatMap(({ days, undone }, index) => {
    const spent = (day: number, main_minor = 40_000, reverses: string | null = null) => ({
      id: crypto.randomUUID(), user_id, type: 'ad_spend' as const, day: ago(day), amount_minor: main_minor, main_minor, currency: 'COP', product_id: products[index]?.id ?? '', order_id: null, reverses,
    });
    const written = days.map((day) => spent(day));
    return [...written, ...(undone === undefined ? [] : [spent(undone, -40_000, written[0]?.id)])];
  });
  await admin.from('products').insert(products).throwOnError();
  await admin.from('product_tests').insert(tests).throwOnError();
  await admin.from('ledger_entries').insert(entries).throwOnError();

  await admin.from('meta_links').insert({ user_id, has_key: true, account: '1', account_name: 'Shop', currency: 'COP', timezone: 'America/Bogota', since: ago(20), read_at: `${ago(1)}T23:00:00-05:00` }).throwOnError();
  const ads = cases.flatMap(({ meta = [] }, index) => meta.map((day, one) => ({ meta_ad: String(index * 10 + one), product_id: products[index]?.id ?? '', day: ago(day) })));
  await admin.from('meta_ads').insert(ads.map(({ meta_ad, product_id }) => ({ user_id, meta_ad, name: 'Ad', place: 'product', product_id }))).throwOnError();
  await admin.from('meta_days').insert(ads.map(({ meta_ad, day }) => ({ user_id, meta_ad, day, amount_minor: 40_000, currency: 'COP', main_minor: 40_000 }))).throwOnError();
  const pending = pendingEntries((await person.rpc('meta_pending').throwOnError()).data);
  // Of the one that was written by hand today, what they wrote.
  expect(pending.filter(({ main_minor }) => main_minor !== 0)).toHaveLength(6);

  const known = tests.flatMap((one) => {
    const figures = testFigures(one, { entries: [...entries satisfies TestEntry[], ...pending], orders: [], costs: COSTS, today: ago(0), tests });
    const reached = [100, 80].find((level) => mayHaveSpent(one, figures) * 100 >= one.loss_limit * level);
    return reached === undefined ? [] : [`${one.id} ${String(reached)} ${String(figures.spent * 100 < one.loss_limit * reached)}`];
  });
  const { data } = await person.rpc('read_notices').throwOnError();
  expect(data.filter(({ kind }) => kind === 'limit').map(({ test_id, n, guessed }) => `${test_id ?? ''} ${String(n)} ${String(guessed)}`).sort()).toEqual(known.sort());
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
