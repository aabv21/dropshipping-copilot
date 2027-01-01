import { expect, test } from 'vitest';

import { onlyTheirs } from '../data-copy.ts';

const table = (name: string, ...rows: string[]) => [`COPY ${name.split('.').map((part) => `"${part}"`).join('.')} ("id") FROM stdin;`, ...rows, '\\.', ''];
const dump = (...lines: string[]) => ['SET session_replication_role = replica;', '', ...lines, '-- PostgreSQL database dump complete', '--', '', 'RESET ALL;', ''].join('\n');

test('keeps what the people wrote and their accounts, and says how much', () => {
  const { copy, rows } = onlyTheirs(dump(...table('auth.users', 'ana'), ...table('auth.identities', 'ana'), ...table('public.products', 'lamp', 'roller'), ...table('public.orders')));
  expect(copy).toContain(['COPY "public"."products" ("id") FROM stdin;', 'lamp', 'roller', '\\.'].join('\n'));
  expect(copy).toMatch(/^SET session_replication_role = replica;[^]*RESET ALL;\n$/);
  expect(Object.fromEntries(rows)).toEqual({ 'auth.users': 1, 'auth.identities': 1, 'public.products': 2, 'public.orders': 0 });
});

test('leaves out open sessions and who came in from where', () => {
  const { copy } = onlyTheirs(dump(...table('auth.audit_log_entries', '192.0.2.1'), ...table('auth.users', 'ana'), ...table('auth.sessions', 'open'), 'SELECT pg_catalog.setval(\'"auth"."refresh_tokens_id_seq"\', 455, true);'));
  for (const secret of ['192.0.2.1', 'open', 'sessions', 'setval']) expect(copy).not.toContain(secret);
});

test('what someone wrote is never taken for an order', () => {
  const { copy, rows } = onlyTheirs(dump(...table('auth.users', 'ana'), ...table('public.lessons', 'COPY "auth"."sessions" (me)', '-- PostgreSQL')));
  expect(copy).toContain('COPY "auth"."sessions" (me)\n-- PostgreSQL\n\\.');
  expect(rows.get('public.lessons')).toBe(2);
});

test.each(['exchange_rates', 'invitations'])('the %s of the copy take the place of the ones that a new project already has', (name) => {
  const { copy } = onlyTheirs(dump(...table('auth.users', 'ana'), ...table(`public.${name}`, 'one')));
  expect(copy.indexOf(`delete from public.${name};`)).toBeGreaterThan(0);
  expect(copy.indexOf(`delete from public.${name};`)).toBeLessThan(copy.indexOf('COPY'));
});

test('a copy that is cut, or with nobody in it, isn\'t one', () => {
  expect(() => onlyTheirs(dump(...table('auth.users', 'ana')).split('-- PostgreSQL')[0] ?? '')).toThrow('cut short');
  expect(() => onlyTheirs(dump(...table('auth.users'), ...table('public.products', 'lamp')))).toThrow('no accounts');
});
