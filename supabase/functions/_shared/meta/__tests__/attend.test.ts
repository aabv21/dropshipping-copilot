import { afterEach, beforeEach, expect, type Mock, test, vi } from 'vitest';

import { handleMeta } from '../attend.ts';
import { KEY, lampAd, madeUpMeta, simulatedMeta } from './simulated.ts';
import type { MadeUpMeta } from './simulated.ts';

const APP = 'https://app.example.com';
const ANA = '11111111-1111-1111-1111-111111111111';
const LUIS = '22222222-2222-2222-2222-222222222222';
const SETTINGS = new Map([['APP_ORIGIN', APP], ['SUPABASE_URL', 'http://db.local'], ['SUPABASE_ANON_KEY', 'anon'], ['SUPABASE_SERVICE_ROLE_KEY', 'service'], ['META_SECRET', 'a-made-up-secret']]);
const STORED = { key: KEY, account: '1111', currency: 'COP', from_day: '2027-01-01', until_day: '2027-01-08' };
const ADS = [lampAd([{ day: '2027-01-07', spend: '12000', chats: 6 }])];
const ACCOUNT = { id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', status: 1, ads: ADS };

let said: Mock;
beforeEach(() => { said = vi.spyOn(console, 'log').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });
const logs = () => said.mock.calls.map(([line]) => (JSON.parse(String(line)) as { outcome: string }).outcome);

type Database = Record<string, (body: Record<string, unknown>) => unknown>;
/** The database and Meta, both made up. `did` keeps what was asked of the database. */
function world(meta: Partial<MadeUpMeta> = {}, database: Database = {}, settings = SETTINGS) {
  const did: [string, Record<string, unknown>][] = [];
  const asked: NonNullable<Parameters<typeof simulatedMeta>[1]> = [];
  const talk = simulatedMeta(madeUpMeta({ accounts: [ACCOUNT], ...meta }), asked);
  const answers: Database = { meta_turn: () => 'ok', meta_key: () => [STORED], due_meta: () => [], ...database };
  const ask = (request: Request) => handleMeta(request, (name) => settings.get(name) ?? '', (url, init) => {
    if (!url.startsWith('http://db.local/')) return talk(url, init);
    const headers = new Headers(init.headers);
    if (url.endsWith('/auth/v1/user')) return Promise.resolve(headers.get('authorization') === 'Bearer ana' ? Response.json({ id: ANA }) : new Response(null, { status: 401 }));
    expect(headers.get('authorization')).toBe('Bearer service');
    const name = url.split('/').at(-1) ?? '';
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    did.push([name, body]);
    const answer = answers[name]?.(body) ?? null;
    return Promise.resolve(answer instanceof Response ? answer : answer === null ? new Response(null, { status: 204 }) : Response.json(answer));
  });
  const send = async (body: unknown, { origin = APP, session = 'ana' }: { origin?: string; session?: string } = {}) => {
    const answer = await ask(new Request('http://localhost/meta', { method: 'POST', headers: { origin, ...(session !== '' && { authorization: `Bearer ${session}` }) }, body: typeof body === 'string' ? body : JSON.stringify(body) }));
    return answer.status === 200 ? await answer.json() as unknown : answer.status;
  };
  const wake = async (secret: string) => {
    const answer = await ask(new Request('http://localhost/meta', { method: 'POST', headers: { 'x-meta-secret': secret }, body: '{}' }));
    return answer.status === 200 ? await answer.json() as unknown : answer.status;
  };
  return { send, wake, ask, did, asked, names: () => did.map(([name]) => name) };
}

test('only the app gets in, and only for someone who is signed in', async () => {
  const { send, ask, did, asked } = world();
  expect(await send({ do: 'read' }, { origin: 'https://elsewhere.example.com' })).toBe(403);
  expect(await send({ do: 'read' }, { session: '' })).toBe(401);
  expect(await send({ do: 'read' }, { session: 'someone' })).toBe(401);
  expect((await ask(new Request('http://localhost/meta', { method: 'OPTIONS', headers: { origin: APP } }))).status).toBe(204);
  for (const body of ['', '[]', 'null', '{"do":"spend"}', { do: 'key' }, { do: 'key', key: 7 }, { do: 'account', id: '1/insights' }, { do: 'account', id: 11 }, { do: 'key', key: 'x'.repeat(3000) }]) expect(await send(body)).toBe(400);
  expect([did, asked]).toEqual([[], []]);
  expect(logs()).toEqual([]);
});

test('without premium nothing is asked of Meta', async () => {
  const { send, asked, names } = world({}, { meta_turn: () => 'premium' });
  for (const body of [{ do: 'key', key: KEY }, { do: 'accounts' }, { do: 'account', id: '1111' }, { do: 'read' }]) expect(await send(body)).toEqual({ kind: 'no', why: 'premium' });
  expect(asked).toEqual([]);
  expect(new Set(names())).toEqual(new Set(['meta_turn']));
});

test('a key that only reads is kept, and its accounts are told', async () => {
  const { send, did } = world({ expires: Date.parse('2027-03-01T00:00:00Z') / 1000 });
  expect(await send({ do: 'key', key: `  ${KEY}\n` })).toEqual({ kind: 'accounts', accounts: [{ id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', isWell: true }] });
  expect(did).toEqual([['meta_turn', { p_user: ANA, p_what: 'key' }], ['save_meta_key', { p_user: ANA, p_key: KEY, p_ends_on: '2027-03-01' }]]);
  expect(logs()).toEqual(['accounts']);
});

test.each<[string, Partial<MadeUpMeta>, string, unknown]>([
  ['one that can spend', { scopes: ['ads_read', 'ads_management'] }, KEY, { kind: 'no', why: 'more', extra: ['ads_management'] }],
  ['one that is not a key', {}, 'two words', { kind: 'no', why: 'bad_key' }],
  ['one that Meta does not know', {}, 'another-made-up-key-0002', { kind: 'no', why: 'bad_key' }],
  ['one with no accounts', { accounts: [] }, KEY, { kind: 'no', why: 'no_accounts' }],
  ['one that needs a signature', { fails: { path: 'adaccounts', status: 400, error: { code: 100, message: 'appsecret_proof' } } }, KEY, { kind: 'no', why: 'proof' }],
])('%s is not kept', async (_what, meta, key, answer) => {
  const { send, names } = world(meta);
  expect(await send({ do: 'key', key })).toEqual(answer);
  expect(names()).not.toContain('save_meta_key');
  expect(logs()).toEqual([`no:${(answer as { why: string }).why}`]);
});

test('the account is one that this key can see, in pesos or dollars, and it is read right away', async () => {
  const other = { ...ACCOUNT, id: '2222', currency: 'EUR' };
  const { send, did, names } = world({ accounts: [ACCOUNT, other] });
  expect(await send({ do: 'accounts' })).toMatchObject({ kind: 'accounts', accounts: [{ id: '1111' }, { id: '2222' }] });
  expect(await send({ do: 'account', id: '3333' })).toEqual({ kind: 'no', why: 'no_accounts' });
  expect(await send({ do: 'account', id: '2222' })).toEqual({ kind: 'no', why: 'currency' });
  expect(names()).not.toContain('choose_meta');
  expect(names()).not.toContain('stop_meta');
  expect(await send({ do: 'account', id: '1111' })).toEqual({ kind: 'read' });
  expect(did.find(([name]) => name === 'choose_meta')?.[1]).toEqual({ p_user: ANA, p_account: '1111', p_name: 'Mi tienda', p_currency: 'COP', p_timezone: 'America/Bogota' });
  expect(did.at(-1)).toEqual(['take_meta', { p_user: ANA, p_account: '1111', p_at: expect.any(String) as unknown, p_trouble: false, p_ads: [{ id: '120000000000001', name: 'Lámpara de luna, anuncio 1', days: [{ day: '2027-01-07', amount: 12_000, chats: 6, clicks: 0 }] }] }]);
});

test('an account that Meta stopped is read all the same, and told', async () => {
  const { send, did } = world({ accounts: [{ ...ACCOUNT, status: 3 }] });
  expect(await send({ do: 'read' })).toEqual({ kind: 'read' });
  expect(did.at(-1)?.[1]).toMatchObject({ p_trouble: true });
});

test('a key that stopped is written down; anything else is only for later', async () => {
  const failing = (error: Record<string, unknown>) => world({ fails: { path: 'insights', status: 400, error } });
  for (const [error, why, stops] of [[{ code: 190 }, 'bad_key', true], [{ code: 200 }, 'cannot_read', true], [{ code: 17 }, 'busy', false], [{ code: 2 }, 'failed', false]] as const) {
    const { send, names } = failing(error);
    expect(await send({ do: 'read' })).toEqual({ kind: 'no', why });
    expect(names().includes('stop_meta')).toBe(stops);
    expect(names()).not.toContain('take_meta');
  }
});

test('when the database fails, so does it, and nobody is told of what', async () => {
  const { send } = world({}, { take_meta: () => new Response(`{"message":"${KEY}"}`, { status: 500 }) });
  expect(await send({ do: 'read' })).toEqual({ kind: 'no', why: 'failed' });
  expect(JSON.stringify(said.mock.calls)).not.toContain(KEY);
  expect(logs()).toEqual(['failed']);
});

test('two questions in a row wait for each other; bringing the numbers again does not', async () => {
  vi.useFakeTimers();
  let turns = 0;
  const { send } = world({}, { meta_turn: () => { turns += 1; return turns === 1 ? 'wait' : 'ok'; } });
  const answer = send({ do: 'accounts' });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await answer).toMatchObject({ kind: 'accounts' });
  const busy = world({}, { meta_turn: () => 'wait' });
  expect(await busy.send({ do: 'read' })).toEqual({ kind: 'no', why: 'wait' });
  expect(busy.names()).toEqual(['meta_turn']);
});

test('the schedule gets in with its secret, and one that fails does not stop the others', async () => {
  const { wake, did } = world({}, { due_meta: () => [LUIS, ANA], meta_key: ({ p_user: user }) => (user === ANA ? [STORED] : [{ ...STORED, key: 'another-made-up-key-0002' }]) });
  for (const secret of ['', 'another-secret']) expect(await wake(secret)).toBe(401);
  expect(did).toEqual([]);
  expect(await wake('a-made-up-secret')).toEqual({ read: 1, failed: 1 });
  expect(did.filter(([name]) => name === 'take_meta' || name === 'stop_meta').map(([name, { p_user: user }]) => [name, user]).sort()).toEqual([['stop_meta', LUIS], ['take_meta', ANA]]);
  expect(logs().sort()).toEqual(['no:bad_key', 'read']);
  const unset = world({}, { due_meta: () => [ANA] }, new Map([...SETTINGS, ['META_SECRET', '']]));
  for (const secret of ['', 'a-made-up-secret']) expect(await unset.wake(secret)).toBe(401);
});
