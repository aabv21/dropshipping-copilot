// `pnpm premium grant <email> [--note <text>] [--until YYYY-MM-DD]` | `pnpm premium revoke <email>`.
// Prints the entitlement row before and after.

import { runAdmin, runFromTerminal, UsageError } from './admin.ts';
import type { AdminClient, AdminDeps, AdminEnv } from './admin.ts';

export type PremiumCommand =
  | { action: 'grant'; email: string; note: string | null; until: string | null }
  | { action: 'revoke'; email: string };

const USAGE = 'Usage: pnpm premium grant <email> [--note <text>] [--until YYYY-MM-DD] | pnpm premium revoke <email>';
const PAGE_SIZE = 200;

function usage(reason: string): UsageError {
  return new UsageError(`${reason}\n${USAGE}`);
}

/** The end of the given UTC day, so `--until 2027-01-01` includes that whole day; null for a date that does not exist. */
export function endOfDay(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const end = new Date(`${date}T23:59:59.999Z`);
  return Number.isNaN(end.getTime()) || end.toISOString().slice(0, 10) !== date ? null : end;
}

function untilTimestamp(until: string | null): string | null {
  return until === null ? null : (endOfDay(until)?.toISOString() ?? null);
}

/** Parses the arguments after `pnpm premium`; throws a usage error for anything else. */
export function parsePremiumArgs(argv: readonly string[], now: Date): PremiumCommand {
  const [action, email, ...rest] = argv;
  if (action !== 'grant' && action !== 'revoke') throw usage('Unknown or missing action.');
  if (email === undefined || email.startsWith('--')) throw usage('Missing email.');

  if (action === 'revoke') {
    if (rest.length > 0) throw usage('revoke takes only an email.');
    return { action, email };
  }

  let note: string | null = null;
  let until: string | null = null;
  for (let index = 0; index < rest.length; index += 2) {
    const [flag, value] = rest.slice(index, index + 2);
    if (flag !== '--note' && flag !== '--until') throw usage(`Unknown option ${String(flag)}.`);
    if (value === undefined || value.startsWith('--')) throw usage(`${flag} needs a value.`);
    if (flag === '--note') {
      note = value;
    } else {
      const end = endOfDay(value);
      if (end === null) throw usage('--until must be a real date as YYYY-MM-DD.');
      if (end.getTime() <= now.getTime()) throw usage('--until is already past.');
      until = value;
    }
  }
  return { action, email, note, until };
}

async function findUserId(client: AdminClient, email: string): Promise<string> {
  const wanted = email.toLowerCase();
  for (let page = 1; ; page += 1) {
    const { data, error } = await client.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error !== null) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === wanted);
    if (match !== undefined) return match.id;
    if (data.users.length < PAGE_SIZE) throw new Error(`No user has the email ${email}.`);
  }
}

async function readRow(client: AdminClient, userId: string): Promise<unknown> {
  const { data, error } = await client.from('entitlements').select('*').eq('user_id', userId).maybeSingle();
  if (error !== null) throw error;
  return data;
}

/**
 * Grants or revokes the grant half of the entitlement; the `purchase_*` columns are never in the write, so a
 * purchase survives either. An omitted note keeps the one already stored.
 */
export async function runPremium(
  command: PremiumCommand,
  client: AdminClient,
): Promise<{ before: unknown; after: unknown }> {
  const userId = await findUserId(client, command.email);
  const before = await readRow(client, userId);
  const updatedAt = new Date().toISOString();

  const row =
    command.action === 'grant'
      ? {
          user_id: userId,
          granted: true,
          granted_until: untilTimestamp(command.until),
          updated_at: updatedAt,
          ...(command.note === null ? {} : { granted_note: command.note }),
        }
      : { user_id: userId, granted: false, granted_until: null, updated_at: updatedAt };

  const { error } = await client.from('entitlements').upsert(row, { onConflict: 'user_id' });
  if (error !== null) throw error;
  return { before, after: await readRow(client, userId) };
}

export function main(argv: readonly string[], env: AdminEnv, deps: AdminDeps): Promise<number> {
  return runAdmin(
    () => parsePremiumArgs(argv, deps.now()),
    async (command, client) => JSON.stringify(await runPremium(command, client), null, 2),
    env,
    deps,
  );
}

if (import.meta.main) await runFromTerminal(main);
