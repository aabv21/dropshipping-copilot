import { expect, test } from 'vitest';

import type { AdminClient } from '../admin.ts';
import { main, parseAssistantArgs, runAssistant } from '../assistant.ts';

test.each([
  [['on', '--cap', '5'], { action: 'on', cap: 5_000_000 }],
  [['on', '--cap', '2.50'], { action: 'on', cap: 2_500_000 }],
  [['off'], { action: 'off' }],
  [['status'], { action: 'status' }],
])('%j', (argv, command) => { expect(parseAssistantArgs(argv)).toEqual(command); });

test.each([
  ['no limit', ['on']], ['a limit of nothing', ['on', '--cap', '0']], ['a limit with a comma', ['on', '--cap', '2,50']], ['a limit that is not an amount', ['on', '--cap', 'lots']],
  // More than anyone means to spend on this: a missing point.
  ['a limit over 1,000', ['on', '--cap', '1001']], ['something else', ['off', 'now']], ['nothing', []], ['another action', ['start']],
])('%s is a usage error', (_what, argv) => { expect(() => parseAssistantArgs(argv)).toThrow(/usage/i); });

/** A project that answers with this row, and remembers what it was asked. */
function project(row: object) {
  const calls: unknown[] = [];
  const rpc = (name: string, args: object) => { calls.push([name, args]); return { single: () => ({ throwOnError: () => Promise.resolve({ data: row }) }) }; };
  return { calls, client: { rpc } as unknown as AdminClient };
}

test('says how it is, and what it spent', async () => {
  const { calls, client } = project({ enabled: true, monthly_cap_micros: 5_000_000, spent_micros: 1_234_567, messages: 640, drafts: 12, photos: 35 });
  expect(await runAssistant({ action: 'on', cap: 5_000_000 }, client)).toBe('On. This month: 640 messages, 12 sets of ads and 35 photos, about 1.23 of 5.00 USD.');
  expect(await runAssistant({ action: 'status' }, client)).toContain('On.');
  expect(calls).toEqual([['manage_assistant', { p_enabled: true, p_cap_micros: 5_000_000 }], ['manage_assistant', {}]]);
});

test('off says so, and keeps the limit', async () => {
  const { calls, client } = project({ enabled: false, monthly_cap_micros: 5_000_000, spent_micros: 0, messages: 0, drafts: 0, photos: 0 });
  expect(await runAssistant({ action: 'off' }, client)).toBe('Off. This month: 0 messages, 0 sets of ads and 0 photos, about 0.00 of 5.00 USD.');
  expect(calls).toEqual([['manage_assistant', { p_enabled: false }]]);
});

test('with no key it does nothing', async () => {
  const errors: string[] = [];
  const createClient = (): never => { throw new Error('no client expected'); };
  expect(await main(['on', '--cap', '5'], {}, { createClient, now: () => new Date(), log: () => undefined, error: (line) => errors.push(line) })).toBe(1);
  expect(errors.join()).toContain('SUPABASE_SERVICE_ROLE_KEY');
});
