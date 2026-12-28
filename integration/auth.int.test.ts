import { afterAll, expect, test } from 'vitest';

import { requestCode, verifyCode } from '../src/auth/emailAuth.ts';
import { codeFor, invite, newEmail, removeInvited, visitor } from './stack.ts';

const captcha = () => Promise.resolve(undefined);

afterAll(removeInvited);

test('an invited person signs in with the emailed code, and again later into the same account', async () => {
  const email = await invite();
  const first = visitor();
  expect(await requestCode(first, { email, locale: 'es', captcha })).toBeNull();
  expect(await verifyCode(first, email, await codeFor(email))).toBeNull();
  const { data: profile } = await first.from('profiles').select('user_id').single();

  await new Promise((resolve) => setTimeout(resolve, 1_100)); // one email per second and address
  const again = visitor();
  expect(await requestCode(again, { email, locale: 'es', captcha })).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await verifyCode(again, email, await codeFor(email))).toBeNull();
  expect((await again.from('profiles').select('user_id').single()).data).toEqual(profile);
});

test('the real server’s refusals get the right message', async () => {
  expect(await requestCode(visitor(), { email: newEmail(), locale: 'es', captcha })).toBe('auth.error.not_invited');
  const email = await invite();
  const person = visitor();
  await requestCode(person, { email, locale: 'es', captcha });
  const right = await codeFor(email);
  expect(await verifyCode(person, email, right === '000000' ? '111111' : '000000')).toBe('auth.error.code');
});
