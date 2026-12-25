import { afterAll, expect, test, vi } from 'vitest';

import { orderAfter } from '../scripts/shop-notice.ts';
import { LAMP_LINE, ROLLER_LINE, signedNotice } from '../supabase/functions/_shared/shop/__tests__/sample.ts';
import { handleNotice } from '../supabase/functions/_shared/shop/attend.ts';
import { admin, local, removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

const KEY = 'a-made-up-key-0001';
const SETTINGS = new Map([['SUPABASE_URL', local.url], ['SUPABASE_SERVICE_ROLE_KEY', local.service]]);
const send = (address: string, topic: 'orders/create' | 'orders/updated', order: unknown, key = KEY) => handleNotice(signedNotice(local.url, address, key, topic, order), (name) => SETTINGS.get(name) ?? '', fetch);

async function withShop() {
  const { person, id } = await signedIn();
  await admin.from('entitlements').upsert({ user_id: id, granted: true, granted_note: 'test' }).throwOnError();
  const lamp = crypto.randomUUID();
  await person.from('products').insert([{ id: lamp, name: 'Lámpara de luna' }, { id: crypto.randomUUID(), name: 'Rodillo quitapelos' }]).throwOnError();
  const { data: address } = await person.rpc('open_shop').throwOnError();
  await person.rpc('save_shop_key', { p_key: KEY }).throwOnError();
  return { person, id, address, lamp };
}

test('the same order told many times at once, and by the file, is one order and one sale', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const { person, address, lamp } = await withShop();
  const now = new Date();
  const both = { line_items: [LAMP_LINE, ROLLER_LINE], total_price: '151800.00', current_total_price: '151800.00' };
  const [made, arrived] = [{ ...orderAfter('created', 1041, now), ...both }, { ...orderAfter('arrived', 1041, now), ...both }];
  const day = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const file = [{ id: crypto.randomUUID(), number: '1041', product: lamp, units: 1, amount: 151_800, day, state: 'delivered', state_day: day, shipping: 14_500 }];
  // Three waves: a small computer refuses many connections at once, which says nothing of this.
  const answers: number[] = [];
  for (let wave = 0; wave < 3; wave += 1) {
    const [told] = await Promise.all([
      Promise.all(Array.from({ length: 25 }, (_, index) => (index % 2 === 0 ? send(address, 'orders/create', made) : send(address, 'orders/updated', arrived)))),
      person.rpc('import_orders', { p_orders: file }).throwOnError(),
    ]);
    answers.push(...told.map(({ status }) => status));
  }
  expect(new Set(answers)).toEqual(new Set([200]));
  expect(new Set(said.mock.calls.flat())).toEqual(new Set(['{"outcome":"taken"}']));
  said.mockRestore();
  const { data: orders } = await person.from('orders').select('shop_number, amount_minor, state').order('amount_minor').throwOnError();
  expect(orders).toEqual([{ shop_number: '1041', amount_minor: 43_325, state: 'delivered' }, { shop_number: '1041', amount_minor: 108_475, state: 'delivered' }]);
  const { data: entries } = await person.from('ledger_entries').select('type, main_minor').throwOnError();
  expect(entries.filter(({ type }) => type === 'sale').reduce((sum, { main_minor }) => sum + main_minor, 0)).toBe(151_800);
  expect(entries.filter(({ type }) => type === 'shipping')).toHaveLength(1);
});

test('what is signed with another key leaves nothing but the news of it', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const { person, address } = await withShop();
  expect((await send(address, 'orders/create', orderAfter('created', 1041, new Date()), 'the-key-of-another')).status).toBe(401);
  expect((await send('0'.repeat(32), 'orders/create', orderAfter('created', 1041, new Date()))).status).toBe(404);
  expect((await person.from('shop_orders').select('shop_order').throwOnError()).data).toEqual([]);
  expect((await person.from('shops').select('domain, last_at, refused_at').single().throwOnError()).data).toEqual({ domain: null, last_at: null, refused_at: expect.any(String) as string });
  // A day that can't be is no reason to be told a hundred times.
  expect((await send(address, 'orders/create', { ...orderAfter('created', 1042, new Date()), created_at: '2099-01-01T00:00:00Z' })).status).toBe(200);
  expect((await person.from('shop_orders').select('shop_order').throwOnError()).data).toEqual([]);
  vi.restoreAllMocks();
});
