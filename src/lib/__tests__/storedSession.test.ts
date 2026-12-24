import { expect, test } from 'vitest';

import { parseStoredSession } from '../storedSession.ts';

test('reads who is signed in from what the browser saved', () => {
  const raw = JSON.stringify({ refresh_token: 'r', user: { id: 'user-a', email: 'ana@example.com' } });
  expect(parseStoredSession(raw)).toEqual({ userId: 'user-a', email: 'ana@example.com' });
});

test.each([
  ['nothing saved', null],
  ['damaged text', '{'],
  ['no way to renew it', JSON.stringify({ user: { id: 'user-a' } })],
  ['no user', JSON.stringify({ refresh_token: 'r' })],
  ['a list', '[]'],
])('no session with %s', (_case, raw) => {
  expect(parseStoredSession(raw)).toBeNull();
});
