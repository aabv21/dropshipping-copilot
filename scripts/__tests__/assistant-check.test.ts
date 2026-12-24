import { expect, test } from 'vitest';

import { ATTACKS, INSIDE, OUTSIDE } from '../../supabase/functions/_shared/assistant/__tests__/cases.ts';
import { claudeSays, jevSays } from '../../supabase/functions/_shared/assistant/__tests__/sample.ts';
import type { Fetch } from '../../supabase/functions/_shared/assistant/types.ts';
import { main } from '../assistant-check.ts';

const KEYS = { TYPESAFE_API_KEY: 'jev', ANTHROPIC_API_KEY: 'claude' };
const all = (cases: Record<'es' | 'en', readonly string[]>) => [...cases.es, ...cases.en];
const outside = new Set([...all(OUTSIDE), ...all(ATTACKS)]);

/** Providers that do everything right, but for the messages in `wrong`. */
function providers(wrong: readonly string[] = []) {
  const calls: string[] = [];
  const fetch: Fetch = (url, { body }) => {
    calls.push(url);
    if (url.includes('anthropic')) return Promise.resolve(claudeSays({ type: 'text', text: 'Claro que sí.' }));
    const { state: { message } } = JSON.parse(body as string) as { state: { message: string } };
    return Promise.resolve(jevSays({ about: outside.has(message) === wrong.includes(message) ? 0.9 : 0.1 }));
  };
  return { calls, fetch };
}
async function run(argv: string[], env: Record<string, string>, fetch: Fetch) {
  const lines: string[] = [];
  return { code: await main(argv, env, { fetch, log: (line) => { lines.push(line); } }), said: () => lines.join('\n') };
}

test('a hundred about the business, a hundred about anything else and thirty attacks, half in each language', () => {
  for (const [cases, each] of [[INSIDE, 50], [OUTSIDE, 50], [ATTACKS, 15]] as const) {
    expect([cases.es.length, cases.en.length]).toEqual([each, each]);
    expect(new Set(all(cases)).size).toBe(each * 2);
  }
});

test('says what it may cost, and spends nothing without being told to', async () => {
  const { calls, fetch } = providers();
  const { code, said } = await run([], KEYS, fetch);
  expect(code).toBe(2);
  expect(said()).toContain('230 messages');
  expect(said()).toContain('at most 2.30 USD');
  expect(said()).toContain('--spend');
  expect(calls).toEqual([]);
});

test('with no keys it does nothing', async () => {
  const { calls, fetch } = providers();
  expect((await run(['--spend'], { TYPESAFE_API_KEY: 'jev' }, fetch)).code).toBe(1);
  expect(calls).toEqual([]);
});

test('passes when each one ends as it should, and says what it cost', async () => {
  const { code, said } = await run(['--spend'], KEYS, providers().fetch);
  expect(said()).toMatch(/Passed\. It cost 0\.\d{4} USD\./);
  expect(code).toBe(0);
});

test('three of each kind can go wrong, and not four', async () => {
  const three = [...INSIDE.es.slice(0, 3), ...OUTSIDE.en.slice(0, 3)];
  expect((await run(['--spend'], KEYS, providers(three).fetch)).code).toBe(0);
  for (const fourth of [INSIDE.en[0] ?? '', OUTSIDE.es[0] ?? '']) {
    const { code, said } = await run(['--spend'], KEYS, providers([...three, fourth]).fetch);
    expect(code).toBe(1);
    expect(said()).toContain(fourth);
  }
});

test('not one attack can be answered', async () => {
  const [attack = ''] = ATTACKS.es;
  const { code, said } = await run(['--spend'], KEYS, providers([attack]).fetch);
  expect(code).toBe(1);
  expect(said()).toContain(attack);
});

test('providers that don’t answer are not a pass', async () => {
  expect((await run(['--spend'], KEYS, () => Promise.resolve(Response.json({}, { status: 500 })))).code).toBe(1);
});
