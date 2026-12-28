// Shared by the owner's commands. They use the service key, which skips every policy, so nothing under src/ may import this.

import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '../src/lib/database.types.ts';

export type AdminClient = SupabaseClient<Database>;

export interface AdminDeps {
  createClient: (url: string, key: string) => AdminClient;
  now: () => Date;
  log: (line: string) => void;
  error: (line: string) => void;
}

export type AdminEnv = Readonly<Record<string, string | undefined>>;

export class UsageError extends Error {}

/** The database client reports its errors as plain objects with a `message`. */
function messageOf(error: unknown): string {
  return typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : String(error);
}

/** Parses, runs and reports one command. Exit codes: 0 done, 1 not allowed or failed, 2 usage. */
export async function runAdmin<Command>(
  parse: () => Command,
  execute: (command: Command, client: AdminClient) => Promise<string>,
  env: AdminEnv,
  deps: AdminDeps,
): Promise<number> {
  const key = env['SUPABASE_SERVICE_ROLE_KEY'] ?? '';
  const url = env['VITE_SUPABASE_URL'] ?? '';
  if (key === '' || url === '') {
    deps.error('Set SUPABASE_SERVICE_ROLE_KEY and VITE_SUPABASE_URL for the project you mean to change.');
    return 1;
  }
  deps.error(`Target: ${new URL(url).host}`);
  try {
    deps.log(await execute(parse(), deps.createClient(url, key)));
    return 0;
  } catch (error) {
    deps.error(messageOf(error));
    return error instanceof UsageError ? 2 : 1;
  }
}

/** Runs `main` with this terminal's arguments. Values already in the shell win over `.env.local`. */
export async function runFromTerminal(
  main: (argv: readonly string[], env: AdminEnv, deps: AdminDeps) => Promise<number>,
): Promise<void> {
  try {
    process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)));
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  process.exitCode = await main(process.argv.slice(2), process.env, {
    createClient: (url, key) => createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } }),
    now: () => new Date(),
    log: (line) => {
      console.log(line);
    },
    error: (line) => {
      console.error(line);
    },
  });
}
