import { isAuthError, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';

import type { Locale, MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';

export type AuthErrorKey = Extract<MessageKey, `auth.error.${string}`>;
export type EmailClient = SupabaseClient<Database>;
/** The token of a solved bot check, or undefined where no check is configured. Rejects if it can't be solved. */
export type CaptchaSolver = () => Promise<string | undefined>;

/** Never the provider's own words: they are in English and written for programmers. */
export function toAuthErrorKey(error: unknown): AuthErrorKey {
  if (isAuthRetryableFetchError(error) || error instanceof TypeError) return 'auth.error.network';
  if (!isAuthError(error)) return 'auth.error.generic';
  // The invitation hook answers with this text and no code of its own.
  if (error.message.includes('not_invited')) return 'auth.error.not_invited';
  if (error.code === 'otp_expired') return 'auth.error.code';
  if (error.code === 'captcha_failed') return 'auth.error.captcha';
  return error.status === 429 ? 'auth.error.rate_limited' : 'auth.error.generic';
}

const clean = (email: string) => email.trim().toLowerCase();

/** Emails a code. Null when it was sent. */
export async function requestCode(client: EmailClient, request: { email: string; locale: Locale; captcha: CaptchaSolver }): Promise<AuthErrorKey | null> {
  const email = clean(request.email);
  // Only stops a half-typed address: the server decides what is an email.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'auth.error.email';
  let captchaToken: string | undefined;
  try {
    captchaToken = await request.captcha();
  } catch {
    return 'auth.error.captcha';
  }
  const { error } = await client.auth.signInWithOtp({ email, options: { data: { locale: request.locale }, ...(captchaToken === undefined ? {} : { captchaToken }) } });
  return error === null ? null : toAuthErrorKey(error);
}

/** Signs in with the code as typed or pasted. Null when the person is in. */
export async function verifyCode(client: EmailClient, email: string, typed: string): Promise<AuthErrorKey | null> {
  const token = typed.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(token)) return 'auth.error.code';
  const { error } = await client.auth.verifyOtp({ email: clean(email), token, type: 'email' });
  return error === null ? null : toAuthErrorKey(error);
}
