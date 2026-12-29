// `pnpm app:publish`: builds the app with the settings of `.env.publish` and puts it on Cloudflare, as `wrangler.jsonc` says.
// With `--dry-run` it does everything but publishing. The steps before the first time are in docs/owner-runbook.md.

import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

// Not `.env.production.local`: the tests in a browser build for production too, and would run against the real project.
const FILE = fileURLToPath(new URL('../.env.publish', import.meta.url));

/** The older keys say in their middle part what they open. */
function roleOf(key: string): unknown {
  try {
    return (JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()) as { role?: unknown }).role;
  } catch {
    return undefined;
  }
}

/** Why an app with these settings can't be published, or null. It never says a key. */
export function wrongWith({ VITE_SUPABASE_URL: url = '', VITE_SUPABASE_ANON_KEY: key = '' }: Readonly<Record<string, string | undefined>>): string | null {
  if (!url.startsWith('https://') || !URL.canParse(url) || new URL(url).origin !== url) return 'VITE_SUPABASE_URL has to be the https address of the project, with nothing after it.';
  if (!key.startsWith('sb_publishable_') && roleOf(key) !== 'anon') return 'VITE_SUPABASE_ANON_KEY has to be the publishable key, or the older "anon" one. Everyone can read it: a secret one would open the data of everybody.';
  return null;
}

if (import.meta.main) {
  try {
    const settings = parseEnv(readFileSync(FILE, 'utf8'));
    const wrong = wrongWith(settings);
    if (wrong !== null) throw new Error(`${FILE}: ${wrong}`);
    console.error(`Target: ${new URL(settings['VITE_SUPABASE_URL'] ?? '').host}`);
    // What was checked is what is built: values of this name in the shell or in another file would win over those of the file.
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VITE_'))), ...settings };
    const run = (...args: string[]) => execFileSync('pnpm', args, { stdio: 'inherit', env });
    run('build', '--mode', 'publish');
    run('wrangler', 'deploy', ...process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error && 'code' in error && error.code === 'ENOENT' ? `${FILE} is missing. Copy .env.example to it, and fill it with the values of the project.` : (error as Error).message);
    process.exitCode = 1;
  }
}
