import { expect, test } from 'vitest';

import { toEnvFile } from '../env-local.ts';

const STATUS = '{"API_URL":"http://127.0.0.1:54621","ANON_KEY":"anon","SERVICE_ROLE_KEY":"srv","DB_URL":"postgresql://x"}';
const WRITTEN = 'VITE_SUPABASE_URL=http://127.0.0.1:54621\nVITE_SUPABASE_ANON_KEY=anon\nSUPABASE_SERVICE_ROLE_KEY=srv\nSUPABASE_DB_URL=postgresql://x\n';

test('the local stack becomes four variables, and only two of them reach the browser', () => {
  expect(toEnvFile(STATUS, '')).toBe(WRITTEN);
  expect(WRITTEN.match(/^VITE_/gm)).toHaveLength(2);
});

test('running it again replaces its own variables and keeps the ones set by hand', () => {
  const existing = `VITE_TURNSTILE_SITE_KEY=by-hand\n${WRITTEN.replace('anon', 'old')}\nOTHER=1\n`;
  expect(toEnvFile(STATUS, existing)).toBe(`${WRITTEN}VITE_TURNSTILE_SITE_KEY=by-hand\nOTHER=1\n`);
});

test.each(['API_URL', 'ANON_KEY', 'SERVICE_ROLE_KEY', 'DB_URL'])('without %s nothing is written', (key) => {
  const status = JSON.stringify({ ...(JSON.parse(STATUS) as Record<string, string>), [key]: undefined });
  expect(() => toEnvFile(status, '')).toThrow(key);
});
