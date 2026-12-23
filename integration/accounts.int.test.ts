import { afterAll, expect, test } from 'vitest';

import { admin, codeFor, newEmail, visitor } from './stack.ts';

const invited: string[] = [];

async function invite(): Promise<string> {
  const email = newEmail();
  const { error } = await admin.from('invitations').insert({ email });
  if (error !== null) throw error;
  invited.push(email);
  return email;
}

afterAll(async () => {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) if (user.email !== undefined && invited.includes(user.email)) await admin.auth.admin.deleteUser(user.id);
  await admin.from('invitations').delete().in('email', invited);
});

test('an invited person gets in with the emailed code and finds their own profile', async () => {
  const email = await invite();
  const person = visitor();
  expect((await person.auth.signInWithOtp({ email, options: { data: { locale: 'en' } } })).error).toBeNull();
  const { data, error } = await person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' });
  expect(error).toBeNull();
  const profiles = await person.from('profiles').select('user_id, language, country, main_currency');
  expect(profiles.data).toEqual([{ user_id: data.user?.id, language: 'en', country: 'CO', main_currency: 'COP' }]);
});

test('someone without an invitation is refused, and no account is created', async () => {
  const email = newEmail();
  const { error } = await visitor().auth.signInWithOtp({ email });
  expect(error).toMatchObject({ status: 403, message: 'not_invited' });
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  expect(data.users.filter((user) => user.email === email)).toEqual([]);
});

test('a password set by someone else before the invited person arrives never opens the account', async () => {
  const email = await invite();
  const password = 'other-persons-password';
  await visitor().auth.signUp({ email, password });

  // One email per second and address; then the newest of the two codes is the valid one.
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  const person = visitor();
  expect((await person.auth.signInWithOtp({ email })).error).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect((await person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' })).error).toBeNull();
  expect((await visitor().auth.signInWithPassword({ email, password })).error).toMatchObject({ code: 'invalid_credentials' });

  // Nor can a password set later open it.
  await person.auth.updateUser({ password: 'their-own-password' });
  expect((await visitor().auth.signInWithPassword({ email, password: 'their-own-password' })).error).toMatchObject({ code: 'invalid_credentials' });
});
