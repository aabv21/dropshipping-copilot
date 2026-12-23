import { createClient } from '@supabase/supabase-js';
import { expect, test } from 'vitest';

import type { Database } from '../../src/lib/database.types.ts';
import { main, parseInviteArgs } from '../invite.ts';

const ENV = { SUPABASE_SERVICE_ROLE_KEY: 'k', VITE_SUPABASE_URL: 'http://127.0.0.1:54621' };

/** The real client over a fake network: `answer` is what the database returns to every request. */
function run(argv: readonly string[], answer: unknown, env: Record<string, string> = ENV, status = 200) {
  const requests: { method: string; url: URL; body: unknown }[] = [];
  const log: string[] = [];
  const error: string[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const text = await request.text();
    requests.push({ method: request.method, url: new URL(request.url), body: text === '' ? null : JSON.parse(text) });
    return Response.json(answer, { status });
  };
  const code = main(argv, env, {
    createClient: (url, key) => createClient<Database>(url, key, { global: { fetch: fakeFetch }, auth: { persistSession: false } }),
    now: () => new Date(),
    log: (line) => log.push(line),
    error: (line) => error.push(line),
  });
  return code.then((exit) => ({ exit, requests, log: log.join('\n'), error: error.join('\n') }));
}

test('an email is stored trimmed and in lower case', () => {
  expect(parseInviteArgs(['add', ' Ana@Example.com ', '--note', 'tester'])).toEqual({ action: 'add', email: 'ana@example.com', note: 'tester' });
  expect(parseInviteArgs(['remove', 'Ana@Example.com'])).toEqual({ action: 'remove', email: 'ana@example.com' });
  expect(parseInviteArgs(['list'])).toEqual({ action: 'list' });
});

test.each([
  ['no action', []],
  ['an unknown action', ['send', 'ana@example.com']],
  ['a missing email', ['add']],
  ['an email without @', ['add', 'ana.example.com']],
  ['an email that starts with @', ['add', '@example.com']],
  ['a note without text', ['add', 'ana@example.com', '--note']],
  ['an unknown option', ['add', 'ana@example.com', '--premium', 'yes']],
  ['extra words on list', ['list', 'all']],
  ['extra words on remove', ['remove', 'ana@example.com', 'now']],
])('%s is a usage error', (_name, argv) => {
  expect(() => parseInviteArgs(argv)).toThrow(/usage/i);
});

test('without the service key it stops before any request', async () => {
  const result = await run(['list'], [], { VITE_SUPABASE_URL: 'http://127.0.0.1:54621' });
  expect(result.exit).toBe(1);
  expect(result.requests).toEqual([]);
  expect(result.error).toContain('SUPABASE_SERVICE_ROLE_KEY');
});

test('add writes the invitation, and names the project it changes', async () => {
  const result = await run(['add', 'Ana@example.com', '--note', 'tester'], []);
  expect(result.exit).toBe(0);
  expect(result.requests).toHaveLength(1);
  expect(result.requests[0]).toMatchObject({ method: 'POST', body: { email: 'ana@example.com', note: 'tester' } });
  expect(result.requests[0]?.url.pathname).toBe('/rest/v1/invitations');
  expect(result.error).toContain('Target: 127.0.0.1:54621');
});

test('remove deletes only that email, and says when there was nothing to remove', async () => {
  const removed = await run(['remove', 'ana@example.com'], [{ email: 'ana@example.com' }]);
  expect(removed.requests[0]).toMatchObject({ method: 'DELETE' });
  expect(removed.requests[0]?.url.searchParams.get('email')).toBe('eq.ana@example.com');
  expect(removed.log).toContain('An account that already exists stays open.');
  expect((await run(['remove', 'ana@example.com'], [])).log).toBe('ana@example.com was not invited.');
});

test('list prints how many there are, then each one', async () => {
  const result = await run(['list'], [{ email: 'ana@example.com', note: 'tester' }, { email: 'leo@example.com', note: null }]);
  expect(result.log).toBe('2 invitations\nana@example.com (tester)\nleo@example.com');
});

test('an error from the database is shown in words', async () => {
  const result = await run(['add', 'ana@example.com'], { message: 'the note is too long', code: '23514', details: null, hint: null }, ENV, 400);
  expect(result.exit).toBe(1);
  expect(result.error).toContain('the note is too long');
});
