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
