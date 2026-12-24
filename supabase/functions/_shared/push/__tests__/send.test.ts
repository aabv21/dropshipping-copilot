import { randomBytes } from 'node:crypto';

import { expect, type Mock, test, vi } from 'vitest';

import { type PushRow, sendAll } from '../send.ts';
import { newPair } from './pair.ts';

type Post = (url: string, init: RequestInit) => Promise<Response>;
// They all leave at once, in no fixed order.
const callTo = (send: Mock<Post>, name: string) => send.mock.calls.find(([url]) => url.endsWith(name))?.[1];

const DEVICE = { p256dh: (await newPair()).publicKey, auth: randomBytes(16).toString('base64url') };
const KEYS = { ...await newPair(), contact: 'mailto:owner@example.com' };
const row = (endpoint: string, more: Partial<PushRow> = {}): PushRow => ({
  endpoint, ...DEVICE,
  language: 'es', details: false, kind: 'limit', product_id: 'p1', test_id: 't1', day: '2026-12-23', n: 100, guessed: false, name: null, spent: null, loss_limit: null, ...more,
});

test('each device gets its message, and the ones that are gone are said', async () => {
  const send = vi.fn<Post>((url) => Promise.resolve(new Response(null, { status: url.endsWith('gone') ? 410 : url.endsWith('lost') ? 404 : url.endsWith('busy') ? 500 : 201 })));
  const rows = [row('https://push.example.net/ok'), row('https://push.example.net/gone'), row('https://push.example.net/lost'), row('https://push.example.net/busy'), row('https://push.example.net/bad', { p256dh: 'nonsense' })];
  expect(await sendAll(rows, KEYS, send)).toEqual({ sent: 1, failed: 2, gone: ['https://push.example.net/gone', 'https://push.example.net/lost'] });
  // The one with a key that isn't one never leaves.
  expect(send).toHaveBeenCalledTimes(4);
  const init = callTo(send, 'ok');
  expect(init).toMatchObject({ method: 'POST', redirect: 'manual' });
  expect(Object.fromEntries(new Headers(init?.headers))).toMatchObject({ 'content-encoding': 'aes128gcm', ttl: '86400', urgency: 'high', authorization: expect.stringMatching(/^vapid t=/) as string });
});

test('a push service that does not answer does not stop the others', async () => {
  const send = vi.fn<Post>((url) => (url.endsWith('down') ? Promise.reject(new TypeError('no route')) : Promise.resolve(new Response(null, { status: 201 }))));
  expect(await sendAll([row('https://push.example.net/down'), row('https://push.example.net/ok', { kind: 'late' })], KEYS, send)).toEqual({ sent: 1, failed: 1, gone: [] });
  expect(new Headers(callTo(send, 'ok')?.headers).get('urgency')).toBe('normal');
});
