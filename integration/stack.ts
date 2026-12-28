// The local stack as seen by the integration tests. They refuse to run against anything else.

import { existsSync } from 'node:fs';

import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '../src/lib/database.types.ts';

const MAILBOX = 'http://127.0.0.1:54624/api/v1';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const variables = new Map(Object.entries(process.env));

function variable(name: string): string {
  const value = variables.get(name);
  if (value === undefined || value === '') throw new Error(`${name} is missing: run pnpm db:start and pnpm env:local`);
  return value;
}

const url = variable('VITE_SUPABASE_URL');
if (new URL(url).hostname !== '127.0.0.1') throw new Error('Integration tests only run against the local stack');

/** What a server function reads from its settings. */
export const local = { url, anon: variable('VITE_SUPABASE_ANON_KEY'), service: variable('SUPABASE_SERVICE_ROLE_KEY') };

const options = { auth: { autoRefreshToken: false, persistSession: false } };

/** A browser that nobody has signed in on. */
export function visitor(): SupabaseClient<Database> {
  return createClient<Database>(url, variable('VITE_SUPABASE_ANON_KEY'), options);
}

export const admin = createClient<Database>(url, variable('SUPABASE_SERVICE_ROLE_KEY'), options);

/** An address nobody has used, so runs never meet. */
export function newEmail(): string {
  return `int-${crypto.randomUUID()}@example.com`;
}

/** The newest code sent to `email`, waiting up to 5 seconds for it. */
export async function codeFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const found = (await (await fetch(`${MAILBOX}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()) as { messages: { ID: string }[] };
    const id = found.messages[0]?.ID;
    if (id !== undefined) {
      const message = (await (await fetch(`${MAILBOX}/message/${id}`)).json()) as { Text: string };
      const code = /\b\d{6}\b/.exec(message.Text)?.[0];
      if (code !== undefined) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`no code arrived for ${email}`);
}

const invited: string[] = [];

/** A new address with an invitation. */
export async function invite(): Promise<string> {
  const email = newEmail();
  const { error } = await admin.from('invitations').insert({ email });
  if (error !== null) throw error;
  invited.push(email);
  return email;
}

/** Removes the invitations of this file and the accounts made with them. */
export async function removeInvited(): Promise<void> {
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data.users) if (user.email !== undefined && invited.includes(user.email)) await admin.auth.admin.deleteUser(user.id);
  await admin.from('invitations').delete().in('email', invited);
}

/** Someone invited who has just signed in with the emailed code. */
export async function signedIn() {
  const email = await invite();
  const person = visitor();
  await person.auth.signInWithOtp({ email });
  const { data, error } = await person.auth.verifyOtp({ email, token: await codeFor(email), type: 'email' });
  if (error !== null) throw error;
  return { person, email, id: data.user?.id ?? '' };
}
