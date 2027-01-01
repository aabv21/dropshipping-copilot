// `pnpm data:copy [folder]`: keeps on this computer a copy of what everyone has in the app. The free plan of Supabase makes none.
// It is of the linked project, or of the local one with `--local`. How to bring it back is in docs/owner-runbook.md.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

// Outside the repo, which is public.
const FOLDER = join(homedir(), 'dropshipping-copilot-copies');

/**
 * What of Supabase's copy is of the people: their accounts and what they wrote. Not the open sessions, nor from where each one came in.
 * The keys of shops and of Meta aren't there either: they are locked with a key of the project, and in another one nothing opens them.
 */
export function onlyTheirs(dump: string): { copy: string; rows: Map<string, number> } {
  if (!dump.includes('\n-- PostgreSQL database dump complete\n')) throw new Error('The copy was cut short, so it wasn\'t kept.');
  const rows = new Map<string, number>();
  let table: string | null = null;
  const lines = dump.split('\n').filter((line) => {
    if (table !== null) {
      const count = rows.get(table);
      if (line === '\\.') table = null;
      else if (count !== undefined) rows.set(table, count + 1);
      return count !== undefined;
    }
    const [, schema = '', name = ''] = /^COPY "(\w+)"\."(\w+)" /.exec(line) ?? [];
    if (name === '') return !line.includes('setval(\'"auth".');
    table = `${schema}.${name}`;
    if (schema === 'public' || table === 'auth.users' || table === 'auth.identities') rows.set(table, 0);
    return rows.has(table);
  });
  if ((rows.get('auth.users') ?? 0) === 0) throw new Error('There are no accounts in it, so it wasn\'t kept.');
  // A new project has these before anyone has an account: it asks for the rates by itself, and its owner is invited. They would be there twice.
  return { copy: [lines[0], 'delete from public.exchange_rates;', 'delete from public.invitations;', ...lines.slice(1)].join('\n'), rows };
}

if (import.meta.main) {
  try {
    const { values, positionals: [folder = FOLDER] } = parseArgs({ options: { local: { type: 'boolean', default: false } }, allowPositionals: true });
    const from = values.local ? '--local' : '--linked';
    const dump = execFileSync('pnpm', ['exec', 'supabase', 'db', 'dump', from, '--data-only', '--use-copy', '--schema', 'public,auth'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 2 ** 29 });
    const { copy, rows } = onlyTheirs(dump);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = join(folder, `${new Date().toLocaleString('sv').replace(' ', '_').replaceAll(':', '-')}.sql`);
    writeFileSync(file, copy, { flag: 'wx', mode: 0o600 });
    const kept = [...rows].filter(([, count]) => count > 0).map(([table, count]) => `${table.slice(table.indexOf('.') + 1)} ${String(count)}`);
    console.log(`Kept in ${file}: ${kept.join(', ')}.\nIt has everyone's emails and money: leave it where only you can open it.`);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
