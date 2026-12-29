import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, expect, test } from 'vitest';

import { removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

test('the copy has what a person wrote, and nothing that lets anyone in', async () => {
  const { person, id: user_id } = await signedIn();
  const name = `Lámpara "de luna"\t${crypto.randomUUID()}`;
  await person.from('products').insert({ id: crypto.randomUUID(), name }).throwOnError();
  const folder = join(mkdtempSync(join(tmpdir(), 'data-copy-')), 'copies');
  const said = execFileSync('node', ['scripts/data-copy.ts', '--local', folder], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const [file = ''] = readdirSync(folder);
  const copy = readFileSync(join(folder, file), 'utf8');
  expect(said).toContain(join(folder, file));
  expect(said).toMatch(/products \d+/);
  expect(copy).toContain(name.replaceAll('\t', '\\t'));
  expect(copy).toContain(user_id);
  const tables = [...copy.matchAll(/^COPY "(\w+)"\."(\w+)" /gm)].map(([, schema = '', table = '']) => `${schema}.${table}`);
  expect(tables.filter((table) => !table.startsWith('public.')).sort()).toEqual(['auth.identities', 'auth.users']);
  // Only its owner can open it.
  expect(statSync(join(folder, file)).mode & 0o777).toBe(0o600);
});
