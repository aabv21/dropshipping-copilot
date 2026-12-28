import { expect, type Mock, test, vi } from 'vitest';

import type { Fetch } from '../../assistant/types.ts';
import { attendNotice, type Deps, handleNotice } from '../attend.ts';
import { PRIVATE, SHOP, shopOrder, signatureOf } from './sample.ts';

const KEY = 'a-made-up-key-0001';
const ADDRESS = 'a1b2c3d4'.repeat(4);
const sign = (body: string, key = KEY) => signatureOf(body, key);

interface Sent { address?: string; method?: string; signature?: string | null; topic?: string; domain?: string; length?: string }
function notice(body: string | ReadableStream<Uint8Array>, { address = ADDRESS, method = 'POST', signature = typeof body === 'string' ? sign(body) : 'x', topic = 'orders/create', domain = SHOP, length }: Sent = {}) {
  const headers = new Headers({ 'x-shopify-topic': topic, 'x-shopify-shop-domain': domain, ...(signature !== null && { 'x-shopify-hmac-sha256': signature }), ...(length !== undefined && { 'content-length': length }) });
  return new Request(`http://localhost/shopify/${address}`, { method, headers, ...(method === 'POST' && { body, duplex: 'half' }) });
}
/** Everything lets it through, unless a test says otherwise. */
const deps = (more: { [Name in keyof Deps]?: Mock<Deps[Name]> } = {}) => ({
  keyOf: vi.fn<Deps['keyOf']>(() => Promise.resolve({ key: KEY, takes: true })), refuse: vi.fn<Deps['refuse']>(() => Promise.resolve()),
  take: vi.fn<Deps['take']>(() => Promise.resolve('taken')), log: vi.fn<Deps['log']>(), ...more,
});
const ORDER = JSON.stringify(shopOrder());

test('an order of the shop is taken, with only what the accounts need', async () => {
  const all = deps();
  const answer = await attendNotice(notice(ORDER), all);
  expect([answer.status, await answer.text()]).toEqual([200, '']);
  expect(all.take).toHaveBeenCalledExactlyOnceWith({ address: ADDRESS, topic: 'orders/create', domain: SHOP, number: 1041, order: expect.objectContaining({ id: '5500001041', name: '1041', state: 'placed' }) as unknown });
  expect(PRIVATE.filter((word) => JSON.stringify(all.take.mock.calls).includes(word))).toEqual([]);
  expect(all.log.mock.calls).toEqual([['taken']]);
});

test('the signature is the one that anyone else would compute', async () => {
  // printf '%s' '{"id":1,"name":"#1041"}' | openssl dgst -sha256 -hmac 'a-made-up-key-0001' -binary | base64
  const all = deps();
  expect((await attendNotice(notice('{"id":1,"name":"#1041"}', { signature: 'Wbue3+a5+Y1E7U2W/iPbK8QRmXftMz8yCTgbgv61Twc=' }), all)).status).toBe(200);
  expect(all.refuse).not.toHaveBeenCalled();
});

test.each<[string, string, Sent]>([
  ['another key', ORDER, { signature: sign(ORDER, 'the-key-of-another-shop') }],
  ['one byte changed', ORDER.replace('99900.00', '99901.00'), { signature: sign(ORDER) }],
  ['no signature', ORDER, { signature: null }],
  ['an empty one', ORDER, { signature: '' }],
  ['one cut short', ORDER, { signature: sign(ORDER).slice(0, 20) }],
  ['one with something after it', ORDER, { signature: `${sign(ORDER)}=` }],
  ['an empty body signed with another key', '', { signature: sign('', 'x') }],
])('%s is refused, and the shop is told', async (_what, body, sent) => {
  const all = deps();
  const answer = await attendNotice(notice(body, sent), all);
  expect([answer.status, await answer.text()]).toEqual([401, '']);
  expect(all.refuse).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  expect(all.take).not.toHaveBeenCalled();
  expect(all.log.mock.calls).toEqual([['refused']]);
});

test('what is not signed is not even read as JSON', async () => {
  const read = vi.spyOn(JSON, 'parse');
  await attendNotice(notice('{"a":', { signature: 'x' }), deps());
  expect(read).not.toHaveBeenCalled();
  read.mockRestore();
});

test('only at an address, and one with no key answers the same as one that is not there', async () => {
  const none = deps({ keyOf: vi.fn<Deps['keyOf']>(() => Promise.resolve(null)) });
  const answers = await Promise.all([attendNotice(notice(ORDER), none), attendNotice(notice(ORDER, { address: 'short' }), deps()), attendNotice(notice(ORDER, { address: `${ADDRESS}/more` }), deps()), attendNotice(notice(ORDER, { address: ADDRESS.toUpperCase() }), deps())]);
  expect(await Promise.all(answers.map(async (answer) => [answer.status, await answer.text()]))).toEqual(Array.from({ length: 4 }, () => [404, '']));
  expect(none.log).not.toHaveBeenCalled();
});

test('only what is sent, not what is asked', async () => {
  const all = deps();
  for (const method of ['GET', 'HEAD', 'DELETE']) expect((await attendNotice(notice('', { method }), all)).status).toBe(405);
  expect(all.keyOf).not.toHaveBeenCalled();
});

test('a body of more than a megabyte is cut off, whatever it says it is', async () => {
  const MEGA = 1_000_000;
  let given = 0;
  const long = () => new ReadableStream<Uint8Array>({ pull: (to) => { given += 100_000; if (given > 5 * MEGA) to.close(); else to.enqueue(new Uint8Array(100_000)); } });
  const all = deps();
  expect((await attendNotice(notice(long()), all)).status).toBe(413);
  // It stopped reading as soon as it was too much.
  expect(given).toBeLessThan(2 * MEGA);
  expect((await attendNotice(notice('x'.repeat(MEGA + 1)), all)).status).toBe(413);
  expect((await attendNotice(notice(ORDER, { length: String(MEGA + 1) }), all)).status).toBe(413);
  expect(all.keyOf).not.toHaveBeenCalled();
  const full = 'x'.repeat(MEGA);
  expect((await attendNotice(notice(full), all)).status).toBe(200);
});

test('a test of the shop, and an order of nothing, only fill their number', async () => {
  const all = deps({ take: vi.fn<Deps['take']>(() => Promise.resolve('test')) });
  await attendNotice(notice(JSON.stringify({ ...shopOrder({ test: true }), id: 820_982_911_946_154_508 })), all);
  await attendNotice(notice(JSON.stringify(shopOrder({ total_price: '0.00', current_total_price: '0.00' }))), all);
  expect(all.take.mock.calls.map(([{ number, order }]) => [number, order])).toEqual([[1041, null], [1041, null]]);
  expect(all.log.mock.calls).toEqual([['test'], ['test']]);
});

test('something signed that is not an order of sale brings nothing, and is answered so that the shop does not insist', async () => {
  const all = deps({ take: vi.fn<Deps['take']>(() => Promise.resolve('ignored')) });
  // The shop did reach the app, so it counts as heard.
  expect((await attendNotice(notice('{"hello":1}'), all)).status).toBe(200);
  expect(all.take).toHaveBeenCalledExactlyOnceWith({ address: ADDRESS, topic: 'orders/create', domain: SHOP, number: null, order: null });
  // In XML, or about something else, it isn't one of the two that were asked for.
  expect((await attendNotice(notice('<order><id>1</id></order>'), all)).status).toBe(200);
  expect((await attendNotice(notice(ORDER, { topic: 'customers/create' }), all)).status).toBe(200);
  expect(all.take).toHaveBeenCalledTimes(1);
  expect(all.log.mock.calls).toEqual([['ignored'], ['ignored'], ['ignored']]);
});

test('the name of the shop is kept only if it is one', async () => {
  const all = deps();
  for (const domain of ['A-Shop.myshopify.com', 'example.com', 'a-shop.myshopify.com.example.com', `${'a'.repeat(200)}.myshopify.com`]) await attendNotice(notice(ORDER, { domain }), all);
  expect(all.take.mock.calls.map(([{ domain }]) => domain)).toEqual(['a-shop.myshopify.com', null, null, null]);
});

test('a connection that breaks halfway is tried again', async () => {
  const all = deps();
  const broken = new ReadableStream<Uint8Array>({ start: (to) => { to.enqueue(new Uint8Array(10)); }, pull: (to) => { to.error(new Error('gone')); } });
  expect((await attendNotice(notice(broken), all)).status).toBe(503);
  expect(all.log.mock.calls).toEqual([['failed']]);
});

test('without premium it is answered and thrown away', async () => {
  const all = deps({ keyOf: vi.fn<Deps['keyOf']>(() => Promise.resolve({ key: KEY, takes: false })) });
  expect((await attendNotice(notice(ORDER), all)).status).toBe(200);
  expect(all.take).not.toHaveBeenCalled();
  expect(all.log.mock.calls).toEqual([['ignored']]);
});

test('when the database does not answer, the shop is asked to try again', async () => {
  const broken = () => Promise.reject(new Error(`could not read ${ADDRESS} ${KEY}`));
  const noKey = deps({ keyOf: vi.fn<Deps['keyOf']>(broken) });
  const noTake = deps({ take: vi.fn<Deps['take']>(broken) });
  expect((await attendNotice(notice(ORDER), noKey)).status).toBe(503);
  expect((await attendNotice(notice(ORDER), noTake)).status).toBe(503);
  expect([...noKey.log.mock.calls, ...noTake.log.mock.calls]).toEqual([['failed'], ['failed']]);
  // One with a false signature is refused anyway.
  expect((await attendNotice(notice(ORDER, { signature: 'x' }), deps({ refuse: vi.fn<Deps['refuse']>(broken) }))).status).toBe(401);
});

// With the database, as the server starts it.
const SETTINGS = new Map([['SUPABASE_URL', 'http://db.test'], ['SUPABASE_SERVICE_ROLE_KEY', 'service']]);
const setting = (name: string) => SETTINGS.get(name) ?? '';
type Answer = (path: string, body: Record<string, unknown>) => Response | Promise<Response>;
const database = (answer: Answer): Fetch => (url, init) => Promise.resolve(answer(url.replace('http://db.test/rest/v1/rpc/', ''), JSON.parse(init.body as string) as Record<string, unknown>));

test('the database is told what came, and nothing of who bought it', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const asked: [string, Record<string, unknown>][] = [];
  const fetch = database((path, body) => { asked.push([path, body]); return Response.json(path === 'shop_key' ? [{ key: KEY, takes: true }] : 'taken'); });
  expect((await handleNotice(notice(ORDER), setting, fetch)).status).toBe(200);
  expect(asked.map(([path, body]) => [path, Object.keys(body)])).toEqual([['shop_key', ['p_address']], ['take_shop_order', ['p_address', 'p_topic', 'p_domain', 'p_number', 'p_order']]]);
  expect(PRIVATE.filter((word) => JSON.stringify(asked).includes(word))).toEqual([]);
  expect(said.mock.calls).toEqual([['{"outcome":"taken"}']]);
  said.mockRestore();
});

test.each([
  ['an order that it can not take is not sent again and again', 400, 200], ['nor one that breaks a rule of its own', 409, 200],
  ['but when it is the database that fails, it is', 500, 503], ['or when it is not ready for it', 404, 503], ['or the key of the server is not the one', 401, 503],
])('%s', async (_what, from, to) => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const fetch = database((path) => (path === 'shop_key' ? Response.json([{ key: KEY, takes: true }]) : Response.json({ message: `${ADDRESS} ${KEY}` }, { status: from })));
  expect((await handleNotice(notice(ORDER), setting, fetch)).status).toBe(to);
  expect(said.mock.calls).toEqual([['{"outcome":"failed"}']]);
  said.mockRestore();
});

test('not knowing whose it is is not the same as nobody', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  expect((await handleNotice(notice(ORDER), setting, database(() => Response.json({ message: 'no' }, { status: 500 })))).status).toBe(503);
  expect((await handleNotice(notice(ORDER), setting, database(() => Response.json([])))).status).toBe(404);
  said.mockRestore();
});

test('it does not wait more than two seconds for the database', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const timeout = vi.spyOn(AbortSignal, 'timeout');
  await handleNotice(notice(ORDER), setting, database((path) => Response.json(path === 'shop_key' ? [{ key: KEY, takes: true }] : 'taken')));
  expect(timeout.mock.calls).toEqual([[2_000]]);
  vi.restoreAllMocks();
});
