// `pnpm env:local`: writes `.env.local` from the running local stack.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENV_FILE = fileURLToPath(new URL('../.env.local', import.meta.url));

/** Our variable, and the name the Supabase CLI gives it. */
const VARIABLES = [
  ['VITE_SUPABASE_URL', 'API_URL'],
  ['VITE_SUPABASE_ANON_KEY', 'ANON_KEY'],
  ['SUPABASE_SERVICE_ROLE_KEY', 'SERVICE_ROLE_KEY'],
  ['SUPABASE_DB_URL', 'DB_URL'],
] as const;

/** `statusJson` is the output of `supabase status -o json`. Lines of `existing` with other variables are kept. */
export function toEnvFile(statusJson: string, existing: string): string {
  const status = new Map<string, unknown>(Object.entries(JSON.parse(statusJson) as Record<string, unknown>));
  const own = VARIABLES.map(([name, source]) => {
    const value = status.get(source);
    if (typeof value !== 'string') throw new Error(`supabase status did not include ${source}`);
    return `${name}=${value}`;
  });
  const kept = existing
    .split('\n')
    .filter((line) => line.trim() !== '' && !VARIABLES.some(([name]) => line.startsWith(`${name}=`)));
  return `${[...own, ...kept].join('\n')}\n`;
}

if (import.meta.main) {
  const status = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  writeFileSync(ENV_FILE, toEnvFile(status, existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : ''), { mode: 0o600 });
  console.log(`Wrote ${ENV_FILE}`);
}
