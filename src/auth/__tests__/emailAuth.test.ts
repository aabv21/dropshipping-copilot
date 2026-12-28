import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { expect, test, vi } from 'vitest';

import { type EmailClient, requestCode, verifyCode } from '../emailAuth.ts';

const answering = (error: unknown = null) => {
  const auth = { signInWithOtp: vi.fn().mockResolvedValue({ error }), verifyOtp: vi.fn().mockResolvedValue({ error }) };
  return { auth, client: { auth } as unknown as EmailClient };
};

test('the email is sent clean, with the language and the bot check', async () => {
  const { auth, client } = answering();
  expect(await requestCode(client, { email: '  Ana@Example.com ', locale: 'es', captcha: () => Promise.resolve('token') })).toBeNull();
  expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: 'ana@example.com', options: { data: { locale: 'es' }, captchaToken: 'token' } });
});

test('with no bot check configured, nothing about it is sent', async () => {
  const { auth, client } = answering();
  await requestCode(client, { email: 'ana@example.com', locale: 'en', captcha: () => Promise.resolve(undefined) });
  expect(auth.signInWithOtp).toHaveBeenCalledWith({ email: 'ana@example.com', options: { data: { locale: 'en' } } });
});

test('if the bot check fails, no code is asked for', async () => {
  const { auth, client } = answering();
  expect(await requestCode(client, { email: 'ana@example.com', locale: 'es', captcha: () => Promise.reject(new Error('blocked')) })).toBe('auth.error.captcha');
  expect(auth.signInWithOtp).not.toHaveBeenCalled();
});

test.each(['', 'ana', 'ana@', 'ana@example', 'a b@example.com'])('"%s" is not an email, and nothing is sent', async (email) => {
  const { auth, client } = answering();
  expect(await requestCode(client, { email, locale: 'es', captcha: () => Promise.resolve(undefined) })).toBe('auth.error.email');
  expect(auth.signInWithOtp).not.toHaveBeenCalled();
});

test.each(['123456', '123 456', ' 123456\n', '123-456'])('the code "%s" is read as 123456', async (typed) => {
  const { auth, client } = answering();
  expect(await verifyCode(client, 'Ana@example.com ', typed)).toBeNull();
  expect(auth.verifyOtp).toHaveBeenCalledWith({ email: 'ana@example.com', token: '123456', type: 'email' });
});

test.each(['12345', '1234567', 'abcdef', ''])('"%s" is not a code, and the server is not asked', async (typed) => {
  const { auth, client } = answering();
  expect(await verifyCode(client, 'ana@example.com', typed)).toBe('auth.error.code');
  expect(auth.verifyOtp).not.toHaveBeenCalled();
});

test.each<[Error, string]>([
  [new AuthApiError('not_invited', 403, undefined), 'auth.error.not_invited'],
  [new AuthApiError('Token has expired or is invalid', 403, 'otp_expired'), 'auth.error.code'],
  [new AuthApiError('slow down', 429, 'over_email_send_rate_limit'), 'auth.error.rate_limited'],
  [new AuthApiError('too many', 429, undefined), 'auth.error.rate_limited'],
  [new AuthApiError('captcha', 400, 'captcha_failed'), 'auth.error.captcha'],
  [new AuthRetryableFetchError('Failed to fetch', 0), 'auth.error.network'],
  [new AuthApiError('something else', 500, 'unexpected_failure'), 'auth.error.generic'],
])('each failure has its own message (%s)', async (error, key) => {
  const { client } = answering(error);
  expect(await verifyCode(client, 'ana@example.com', '123456')).toBe(key);
});
