import { expect, test } from 'vitest';

import { signatureOf } from '../../supabase/functions/_shared/shop/__tests__/sample.ts';
import { readOrder } from '../../supabase/functions/_shared/shop/order.ts';
import { noticeOf, orderAfter } from '../shop-notice.ts';

const NOW = new Date('2026-12-25T15:00:00Z');
const ADDRESS = '0123456789abcdef'.repeat(2);
const LOCAL = 'http://127.0.0.1:54621';

test('each thing that can happen to an order is what it says', () => {
  const states = (['created', 'sent', 'arrived', 'cancelled', 'returned'] as const).map((what) => { const read = readOrder(orderAfter(what, 1050, NOW)); return read.is === 'order' ? [read.order.name, read.order.state] : read.is; });
  expect(states).toEqual([['1050', 'placed'], ['1050', 'shipped'], ['1050', 'delivered'], ['1050', 'cancelled'], ['1050', 'returned']]);
  expect(readOrder(orderAfter('test', 1050, NOW))).toEqual({ is: 'no_sale', number: 1050 });
});

test('it is signed with the key of the shop, unless a false one is asked for', async () => {
  for (const [what, key] of [['created', 'a-made-up-key'], ['false', 'not a-made-up-key']] as const) {
    const sent = noticeOf([ADDRESS, 'a-made-up-key', what], LOCAL, NOW);
    expect(sent.url).toBe(`${LOCAL}/functions/v1/shopify/${ADDRESS}`);
    expect(sent.headers.get('x-shopify-hmac-sha256')).toBe(signatureOf(await sent.text(), key));
  }
});

test('it only goes to this computer, and says how it is used', () => {
  expect(() => noticeOf([ADDRESS, 'a-made-up-key', 'created'], 'https://project.supabase.co', NOW)).toThrow('only go to the local app');
  for (const argv of [[], [ADDRESS], [ADDRESS, 'k', 'eaten'], ['short', 'k', 'created'], [ADDRESS, 'k', 'created', '0']]) expect(() => noticeOf(argv, LOCAL, NOW)).toThrow('Usage');
});
