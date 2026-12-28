// `pnpm invite add <email> [--note <text>]` | `pnpm invite remove <email>` | `pnpm invite list`.

import { runAdmin, runFromTerminal, UsageError } from './admin.ts';
import type { AdminClient, AdminDeps, AdminEnv } from './admin.ts';

export type InviteCommand =
  | { action: 'add'; email: string; note: string | null }
  | { action: 'remove'; email: string }
  | { action: 'list' };

function usage(reason: string): UsageError {
  return new UsageError(`${reason}\nUsage: pnpm invite add <email> [--note <text>] | remove <email> | list`);
}

export function parseInviteArgs(argv: readonly string[]): InviteCommand {
  const [action, address, ...rest] = argv;
  if (action === 'list') {
    if (address !== undefined) throw usage('list takes nothing else.');
    return { action };
  }
  if (action !== 'add' && action !== 'remove') throw usage('Unknown or missing action.');

  const email = address?.trim().toLowerCase() ?? '';
  if (email.indexOf('@') < 1) throw usage('Missing or invalid email.');
  if (action === 'remove') {
    if (rest.length > 0) throw usage('remove takes only an email.');
    return { action, email };
  }

  const [flag, note, ...extra] = rest;
  if (flag === undefined) return { action, email, note: null };
  if (flag !== '--note' || note === undefined || extra.length > 0) throw usage('The only option is --note <text>.');
  return { action, email, note };
}

export async function runInvite(command: InviteCommand, client: AdminClient): Promise<string> {
  const invitations = client.from('invitations');
  if (command.action === 'add') {
    const { error } = await invitations.upsert({ email: command.email, note: command.note });
    if (error !== null) throw error;
    return `${command.email} can now create an account.`;
  }
  if (command.action === 'remove') {
    const { data, error } = await invitations.delete().eq('email', command.email).select('email');
    if (error !== null) throw error;
    return data.length === 0
      ? `${command.email} was not invited.`
      : `${command.email} can no longer create an account. An account that already exists stays open.`;
  }
  const { data, error } = await invitations.select('email, note').order('created_at');
  if (error !== null) throw error;
  const lines = data.map(({ email, note }) => (note === null ? email : `${email} (${note})`));
  return [`${String(data.length)} invitations`, ...lines].join('\n');
}

export function main(argv: readonly string[], env: AdminEnv, deps: AdminDeps): Promise<number> {
  return runAdmin(() => parseInviteArgs(argv), runInvite, env, deps);
}

if (import.meta.main) await runFromTerminal(main);
