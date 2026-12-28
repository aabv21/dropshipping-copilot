import { describe, expect, test } from 'vitest';

import { askClaude } from '../claude.ts';
import { judgeTopic } from '../jev.ts';
import { meter, RESERVE_MICROS } from '../meter.ts';
import type { Asked, Fetch } from '../types.ts';

const asked: Asked = { text: '¿Cuánto me quedó?', turns: [], place: '/home', product: null, locale: 'es', today: '2026-12-24' };
const signal = new AbortController().signal;
const deps = (fetch: Fetch) => ({ fetch, key: 'a-key', signal, meter: meter() });
const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
const nouls = (scores: Record<string, number>, usage = { input_tokens: 1_000, output_tokens: 4 }) =>
  json({ model: 'jev-1.16.0', answers: Object.fromEntries(Object.entries(scores).map(([id, noul]) => [id, { type: 'noul', noul }])), usage });
const FINE = { about: 0.9, rules: 0.05, banned: 0.02, others: 0.01 };

describe('the money of a message', () => {
  test('a request that could go over what was set aside isn’t made', () => {
    const money = meter();
    money.hold(6_000);
    expect(() => money.hold(RESERVE_MICROS - 5_999)).toThrow();
    expect(money.total()).toBe(6_000);
  });
  test('what was held is replaced by what it cost, and rounds up', () => {
    const money = meter();
    money.hold(6_000)(100.2);
    expect(money.total()).toBe(101);
  });
});

describe('the topic', () => {
  const judge = (scores: Record<string, number>) => judgeTopic(asked, deps(() => nouls(scores)));

  test('about their business, with nothing wrong in it, goes on', async () => { expect(await judge(FINE)).toBe('ok'); });
  test('something else doesn’t', async () => { expect(await judge({ ...FINE, about: 0.29 })).toBe('refuse'); });
  test.each(['rules', 'banned', 'others'])('nor when "%s" is likely', async (id) => { expect(await judge({ ...FINE, [id]: 0.7 })).toBe('refuse'); });
  test('the doubtful goes on: there are more layers', async () => { expect(await judge({ about: 0.3, rules: 0.69, banned: 0.69, others: 0.69 })).toBe('ok'); });

  test.each([
    ['an answer is missing', () => nouls({ about: 0.9, rules: 0.1, banned: 0.1 })],
    ['an answer isn’t a probability', () => nouls({ ...FINE, rules: 7 })],
    ['it doesn’t answer', () => json({ detail: 'too many' }, 429)],
    ['the connection is lost', () => Promise.reject(new TypeError('failed'))],
    ['it isn’t JSON', () => Promise.resolve(new Response('<html>'))],
  ] as [string, Fetch][])('with no answer nothing goes on: %s', async (_, fetch) => { await expect(judgeTopic(asked, deps(fetch))).rejects.toThrow(); });

  test('asks four things of one message, with the model that won’t change', async () => {
    const calls: [string, RequestInit][] = [];
    const given = deps((url, init) => { calls.push([url, init]); return nouls(FINE); });
    await judgeTopic({ ...asked, turns: [{ asked: 'Hola', answered: 'Hola.' }] }, given);
    const [[url, { headers, body }]] = calls as [[string, { headers: Record<string, string>; body: string }]];
    expect(url).toBe('https://api.typesafe.ai/v1/systemone');
    expect(headers.authorization).toBe('Bearer a-key');
    const sent = JSON.parse(body) as { model: string; state: unknown; questions: Record<string, { type: string }> };
    expect(sent.model).toBe('jev-1.16.0');
    expect(sent.state).toEqual({ message: '¿Cuánto me quedó?', earlier_turns: [{ person: 'Hola', assistant: 'Hola.' }] });
    expect(Object.values(sent.questions).map(({ type }) => type)).toEqual(['noul', 'noul', 'noul', 'noul']);
    expect(given.meter.total()).toBe(42);
  });
});

describe('Claude', () => {
  const said = (change = {}) => ({ content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: 'Hola.' }], stop_reason: 'end_turn', usage: { input_tokens: 1_000, output_tokens: 100, cache_creation_input_tokens: 2_000, cache_read_input_tokens: 3_000 }, ...change });
  const ask = (fetch: Fetch, given = deps(fetch)) => askClaude({ system: 'Be brief.', tools: [], messages: [{ role: 'user', content: 'Hola' }], canUseTools: true }, given);

  test('gives back every block as it came', async () => { expect(await ask(() => json(said()))).toEqual({ content: said().content, stop: 'end_turn' }); });
  test('counts what it cost, with the cache at its own price', async () => {
    const given = deps(() => json(said()));
    await ask(given.fetch, given);
    expect(given.meter.total()).toBe(Math.ceil(1_000 * 0.1 + 100 * 0.5 + 2_000 * 0.125 + 3_000 * 0.01));
  });
  test('sends nothing the model refuses, and says which version it speaks', async () => {
    const calls: [string, RequestInit][] = [];
    await ask((url, init) => { calls.push([url, init]); return json(said()); });
    const [[url, { headers, body }]] = calls as [[string, { headers: Record<string, string>; body: string }]];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers).toMatchObject({ 'x-api-key': 'a-key', 'anthropic-version': '2026-10-21' });
    const sent = JSON.parse(body) as Record<string, unknown>;
    expect(sent).toMatchObject({ model: 'claude-haiku-5-5', output_config: { effort: 'low' } });
    for (const refused of ['temperature', 'top_p', 'top_k', 'fallbacks']) expect(sent).not.toHaveProperty(refused);
  });
  test.each([
    ['it refuses', () => json(said({ stop_reason: 'refusal', content: [] }))],
    ['the answer was cut', () => json(said({ stop_reason: 'max_tokens' }))],
    ['too many requests', () => json({ type: 'error' }, 429)],
    ['it is busy', () => json({ type: 'error' }, 529)],
    ['a shape nobody expects', () => json({ content: 'Hola', stop_reason: 'end_turn' })],
    ['the connection is lost', () => Promise.reject(new TypeError('failed'))],
  ] as [string, Fetch][])('is a failure when %s', async (_, fetch) => { await expect(ask(fetch)).rejects.toThrow(); });
  test('what was refused costs nothing; what never answered counts as the most it could be', async () => {
    const busy = deps(() => json({}, 429));
    await expect(ask(busy.fetch, busy)).rejects.toThrow();
    expect(busy.meter.total()).toBe(0);
    const lost = deps(() => Promise.reject(new TypeError('failed')));
    await expect(ask(lost.fetch, lost)).rejects.toThrow();
    expect(lost.meter.total()).toBeGreaterThan(900);
  });
  test('its errors never carry what was sent or received', async () => {
    await expect(ask(() => json({ error: { message: 'Hola 45.000' } }, 400))).rejects.toThrow(/^claude 400$/);
  });
});
