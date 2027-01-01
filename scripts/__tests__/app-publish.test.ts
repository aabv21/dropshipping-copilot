import { Buffer } from 'node:buffer';

import { expect, test } from 'vitest';

import { wrongWith } from '../app-publish.ts';

const URL_OF = 'https://abcdefghijklmnopqrst.supabase.co';
const jwt = (role: string) => ['{}', JSON.stringify({ role }), 'signed'].map((part) => Buffer.from(part).toString('base64url')).join('.');
const settings = (url: string, key: string) => ({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key });

test('the address of the project and its public key are enough, with either kind of key', () => {
  expect(wrongWith(settings(URL_OF, 'sb_publishable_made-up'))).toBeNull();
  expect(wrongWith(settings(URL_OF, jwt('anon')))).toBeNull();
});

test.each([['nothing', undefined], ['this computer', 'http://127.0.0.1:54621'], ['a page of the dashboard', 'https://supabase.com/dashboard/project/abc'], ['a bar at the end', `${URL_OF}/`]])('an address that is %s is not published', (_what, url) => {
  expect(wrongWith({ ...settings('', jwt('anon')), VITE_SUPABASE_URL: url })).toContain('VITE_SUPABASE_URL');
});

test.each([['missing', ''], ['the secret one', 'sb_secret_made-up'], ['the old secret one', jwt('service_role')], ['cut', jwt('anon').slice(0, 5)]])('a key that is %s is not published, nor said', (_what, key) => {
  const wrong = wrongWith(settings(URL_OF, key));
  expect(wrong).toContain('VITE_SUPABASE_ANON_KEY');
  if (key !== '') expect(wrong).not.toContain(key);
});
