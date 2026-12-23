import { afterAll, expect, test } from 'vitest';

import { requestCode, verifyCode } from '../src/auth/emailAuth.ts';
import { CHANNELS, EXPERIENCES, NICHES } from '../supabase/functions/_shared/niches.ts';
import { codeFor, invite, removeInvited, visitor } from './stack.ts';

afterAll(removeInvited);

async function signedIn() {
  const email = await invite();
  const person = visitor();
  await requestCode(person, { email, locale: 'es', captcha: () => Promise.resolve(undefined) });
  await verifyCode(person, email, await codeFor(email));
  const { data } = await person.auth.getUser();
  return { person, id: data.user?.id ?? '' };
}

test('the database accepts every choice the app offers', async () => {
  const { person, id } = await signedIn();
  const save = (fields: object) => person.from('profiles').update(fields).eq('user_id', id).select('user_id').single();
  expect((await save({ sells_on: [...CHANNELS] })).error).toBeNull();
  expect((await save({ niches_liked: [...NICHES], niches_never: [] })).error).toBeNull();
  expect((await save({ niches_liked: [], niches_never: [...NICHES] })).error).toBeNull();
  for (const experience of EXPERIENCES) expect((await save({ experience })).error).toBeNull();
  expect((await save({ sells_on: ['somewhere_else'] })).error).toMatchObject({ code: '23514' });
});

test('the first steps end only with a budget, and a budget holds at least one test', async () => {
  const { person, id } = await signedIn();
  const budget = (monthly: number, loss: number) => person.from('profiles').update({ monthly_test_budget: monthly, max_loss_per_test: loss }).eq('user_id', id).select('user_id').single();
  expect((await person.rpc('complete_onboarding')).error).toMatchObject({ message: 'budget_required' });
  expect((await budget(690_000, 690_001)).error).toMatchObject({ code: '23514' });
  expect((await budget(690_000, 210_000)).error).toBeNull();
  expect((await person.rpc('complete_onboarding')).error).toBeNull();
  const { data } = await person.from('profiles').select('onboarding_completed_at').single();
  expect(data?.onboarding_completed_at).not.toBeNull();
});
