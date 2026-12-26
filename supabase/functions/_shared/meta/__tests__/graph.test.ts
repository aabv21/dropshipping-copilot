import { expect, test } from 'vitest';

import { graph, MetaNo } from '../graph.ts';
import { KEY, lampAd, madeUpMeta, simulatedMeta } from './simulated.ts';
import type { MadeUpAd, MadeUpMeta } from './simulated.ts';

type Asked = NonNullable<Parameters<typeof simulatedMeta>[1]>;
const talk = (more: Partial<MadeUpMeta> = {}, asked: Asked = []) => graph(KEY, simulatedMeta(madeUpMeta(more), asked), new AbortController().signal);
const withAds = (ads: MadeUpAd[], currency = 'COP') => ({ accounts: [{ id: '1111', name: 'Mi tienda', currency, timezone: 'America/Bogota', status: 1, ads }] });
/** Why it says no, and what it tells of it. */
const why = async (asked: Promise<unknown>) => asked.then(() => 'yes', (error: unknown) => (error instanceof MetaNo ? [error.why, ...error.extra].join(' ') : 'broken'));
const failing = (error: Record<string, unknown>, status = 400) => talk({ fails: { path: '', status, error } }).accounts();

test('the key goes in the header, and only to Meta', async () => {
  const asked: Asked = [];
  const meta = talk(withAds([lampAd([{ day: '2027-01-05', spend: '1' }, { day: '2027-01-06', spend: '2' }, { day: '2027-01-07', spend: '3' }])]), asked);
  await meta.check();
  await meta.accounts();
  await meta.account('1111');
  await meta.adDays('1111', 'COP', '2027-01-01', '2027-01-08');
  expect(new Set(asked.map(({ url, method, headers }) => `${method} ${url.origin} ${url.pathname.split('/')[1] ?? ''} ${headers.get('authorization') ?? ''}`))).toEqual(new Set([`GET https://graph.facebook.com v27.0 Bearer ${KEY}`]));
  // To know what a key can do, Meta asks for it as a question too.
  expect(asked.filter(({ url }) => url.href.includes(KEY)).map(({ url }) => url.pathname)).toEqual(['/v27.0/debug_token']);
});

test('a key that can do more than read is refused, and so is one that cannot read', async () => {
  expect(await talk().check()).toEqual({ endsOn: null });
  expect(await why(talk({ scopes: ['ads_read', 'ads_management', 'pages_show_list', 'public_profile', 'email'] }).check())).toBe('more ads_management pages_show_list');
  expect(await why(talk({ scopes: ['public_profile'] }).check())).toBe('cannot_read');
  expect(await why(talk({ scopes: ['ads_read'], isValid: false }).check())).toBe('bad_key');
  // Nothing is believed of an answer that says nothing.
  expect(await why(graph(KEY, () => Promise.resolve(Response.json({ data: { is_valid: true } })), new AbortController().signal).check())).toBe('failed');
});

test('the day it ends is the first of the two that Meta gives', async () => {
  const at = (day: string) => Date.parse(`${day}T12:00:00Z`) / 1000;
  expect(await talk({ expires: at('2027-03-01') }).check()).toEqual({ endsOn: '2027-03-01' });
  expect(await talk({ expires: at('2027-03-01'), dataExpires: at('2027-02-01') }).check()).toEqual({ endsOn: '2027-02-01' });
  expect(await talk({ dataExpires: at('2027-02-01') }).check()).toEqual({ endsOn: '2027-02-01' });
});

test('the accounts come page by page', async () => {
  const account = (id: string, status: number) => ({ id, name: `Cuenta ${id}`, currency: 'COP', timezone: 'America/Bogota', status, ads: [] });
  const found = await talk({ accounts: [account('1', 1), account('2', 3), account('3', 9), account('4', 101), account('5', 2)] }).accounts();
  expect(found.map(({ id, isWell }) => `${id} ${String(isWell)}`)).toEqual(['1 true', '2 false', '3 true', '4 false', '5 false']);
  expect(found[0]).toEqual({ id: '1', name: 'Cuenta 1', currency: 'COP', timezone: 'America/Bogota', isWell: true });
  expect(await talk({ accounts: [] }).accounts()).toEqual([]);
  expect(await why(talk().account('2222'))).toBe('cannot_read');
});

test('each ad with what it spent on each day, also the ones that were deleted', async () => {
  const asked: Asked = [];
  const ads = [
    lampAd([{ day: '2026-10-20', spend: '5339.5', chats: 6, clicks: 20 }, { day: '2027-01-07', spend: '12000', chats: 1 }, { day: '2027-01-08', spend: '0' }]),
    lampAd([{ day: '2027-01-02', spend: '7000.00', clicks: 9 }], { id: '2', name: '  Video\n nuevo ', gone: true }),
  ];
  const found = await talk(withAds(ads), asked).adDays('1111', 'COP', '2026-10-11', '2027-01-08');
  expect(found).toEqual([
    { id: '120000000000001', name: 'Lámpara de luna, anuncio 1', days: [{ day: '2026-10-20', amount: 5340, chats: 6, clicks: 20 }, { day: '2027-01-07', amount: 12_000, chats: 1, clicks: 0 }, { day: '2027-01-08', amount: 0, chats: 0, clicks: 0 }] },
    { id: '2', name: 'Video nuevo', days: [{ day: '2027-01-02', amount: 7000, chats: 0, clicks: 9 }] },
  ]);
  // Thirty days at a time: Meta refuses to add up too much at once.
  const ranges = new Set(asked.map(({ url }) => url.searchParams.get('time_range')));
  expect([...ranges].sort()).toEqual(['{"since":"2026-10-11","until":"2026-11-09"}', '{"since":"2026-11-10","until":"2026-12-09"}', '{"since":"2026-12-10","until":"2027-01-08"}']);
  expect(await talk(withAds([lampAd([{ day: '2027-01-07', spend: '12.34' }])], 'USD')).adDays('1111', 'USD', '2027-01-07', '2027-01-08')).toMatchObject([{ days: [{ amount: 1234 }] }]);
});

test('what is not understood is not skipped: a day that is missing would look like a day with no ads', async () => {
  const good = { day: '2027-01-07', spend: '1' };
  const read = (ad: MadeUpAd) => why(talk(withAds([ad])).adDays('1111', 'COP', '2027-01-01', '2027-01-08'));
  expect(await read(lampAd([good]))).toBe('yes');
  for (const ad of [lampAd([{ ...good, spend: 'mucho' }]), lampAd([{ ...good, spend: '-1' }]), lampAd([{ ...good, spend: '9999999999999999' }]), lampAd([good], { id: '1/x' }), lampAd([{ ...good, chats: 1.5 }])]) expect(await read(ad)).toBe('failed');
  const answers = (body: unknown) => graph(KEY, () => Promise.resolve(Response.json(body)), new AbortController().signal).adDays('1111', 'COP', '2027-01-01', '2027-01-08');
  for (const body of [{}, { data: {} }, { data: [null] }, { data: [{ ad_id: '1', ad_name: 'A', spend: '1', date_start: '2027-01-01', date_stop: '2027-01-08' }] }, { data: [{ ad_id: '1', ad_name: 'A', spend: '1', date_start: '2027-02-31', date_stop: '2027-02-31' }] }]) expect(await why(answers(body))).toBe('failed');
});

test('each no of Meta says what to do', async () => {
  expect(await why(failing({ code: 190, error_subcode: 463 }))).toBe('bad_key');
  for (const code of [10, 200, 294]) expect(await why(failing({ code }, 403))).toBe('cannot_read');
  for (const code of [4, 17, 32, 613, 80_000, 80_004]) expect(await why(failing({ code }))).toBe('busy');
  expect(await why(failing({}, 429))).toBe('busy');
  expect(await why(failing({ code: 100, message: 'API calls from the server require an appsecret_proof argument' }))).toBe('proof');
  expect(await why(failing({ code: 100, error_subcode: 1_487_534 }))).toBe('too_much');
  expect(await why(failing({ code: 100 }))).toBe('failed');
  expect(await why(failing({ code: 1 }, 500))).toBe('failed');
  expect(await why(graph(KEY, () => Promise.resolve(new Response('<html>', { status: 502 })), new AbortController().signal).accounts())).toBe('failed');
  expect(await why(graph(KEY, () => Promise.reject(new TypeError(`could not reach ?token=${KEY}`)), new AbortController().signal).accounts())).toBe('failed');
});

test('it stops when there is no end to it', async () => {
  const days = Array.from({ length: 30 }, (_, index) => ({ day: new Date(Date.UTC(2027, 0, index + 1)).toISOString().slice(0, 10), spend: '1' }));
  expect(await why(talk({ ...withAds([lampAd(days)]), page: 1 }).adDays('1111', 'COP', '2027-01-01', '2027-01-30'))).toBe('too_much');
  const endless = graph(KEY, () => Promise.resolve(new Response(new ReadableStream({ pull(control) { control.enqueue(new Uint8Array(1_000_000)); } }))), new AbortController().signal);
  expect(await why(endless.accounts())).toBe('too_much');
});

test('nothing that it says has the key', async () => {
  for (const fetch of [() => Promise.reject(new Error(KEY)), () => Promise.resolve(Response.json({ error: { code: 190, message: KEY } }, { status: 400 }))]) {
    const error: unknown = await graph(KEY, fetch, new AbortController().signal).accounts().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(MetaNo);
    expect(JSON.stringify([String(error), error, error instanceof Error ? [error.stack, error.cause] : []])).not.toContain(KEY);
  }
});
