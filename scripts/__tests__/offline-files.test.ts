import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { expect, test } from 'vitest';

import { offlineFiles } from '../offline-files.ts';

function build(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'offline-files-'));
  mkdirSync(join(dir, 'assets'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}
const site = { 'index.html': '<p>', 'sw.js': 'worker', 'icon.svg': '<svg>', 'assets/app-1.js': 'app', 'assets/app-1.js.map': '{}' };

test('lists every file the app needs, with the page under "/" and without the worker itself nor what only the host reads', () => {
  expect(offlineFiles(build({ ...site, _headers: '/*' })).files.toSorted()).toEqual(['/', '/assets/app-1.js', '/icon.svg']);
});

test('the version changes when any file does, even if no name changes', () => {
  const before = offlineFiles(build(site)).version;
  expect(offlineFiles(build({ ...site, 'sw.js': 'other' })).version).toBe(before);
  expect(offlineFiles(build({ ...site, 'icon.svg': '<svg id="new">' })).version).not.toBe(before);
});
