import { afterAll, expect, test } from 'vitest';

import { requestCode } from '../src/auth/emailAuth.ts';
import { admin, codeFor, removeInvited, signedIn, visitor } from './stack.ts';

afterAll(removeInvited);

test('deleting takes everything of one person, on every device, and nothing of another', async () => {
  const [{ person, email, id }, other] = await Promise.all([signedIn(), signedIn()]);
  const phone = visitor();
  await new Promise((resolve) => setTimeout(resolve, 1_100)); // one email per second and address
  await phone.auth.signInWithOtp({ email });
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect((await phone.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })).error).toBeNull();

  const { data: mine } = await person.rpc('export_my_data');
  expect(mine).toMatchObject({ email, data: { profiles: [{ user_id: id }] } });
  expect(JSON.stringify(mine)).not.toContain(other.id);

  expect((await person.rpc('delete_my_account')).error).toBeNull();
  expect((await admin.auth.admin.getUserById(id)).data.user).toBeNull();
  expect((await phone.auth.refreshSession()).error).not.toBeNull();
  expect((await phone.from('profiles').select('user_id')).data ?? []).toEqual([]);
  // The invitation held their email too, so coming back takes a new one.
  expect(await requestCode(visitor(), { email, locale: 'es', captcha: () => Promise.resolve(undefined) })).toBe('auth.error.not_invited');
  expect((await other.person.from('profiles').select('user_id')).data).toEqual([{ user_id: other.id }]);
});

test('renewing the session does not count as signing in again, so an open phone cannot delete the account', async () => {
  const { person } = await signedIn();
  const claims = async () => {
    const { data } = await person.auth.getSession();
    return JSON.parse(Buffer.from(data.session?.access_token.split('.')[1] ?? '', 'base64url').toString()) as { iat: number; amr: unknown };
  };
  const before = await claims();
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  await person.auth.refreshSession();
  const after = await claims();
  expect(after.iat).toBeGreaterThan(before.iat);
  expect(after.amr).toEqual(before.amr);
});
