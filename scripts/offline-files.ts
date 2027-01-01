import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

/** What the service worker saves: every built file, and a version that changes when any of them does. */
export function offlineFiles(dir: string): { version: string; files: string[] } {
  const names = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(dir.length + 1).split(sep).join('/'))
    .filter((name) => name !== 'sw.js' && name !== '_headers' && !name.endsWith('.map'))
    .sort();
  const hash = createHash('sha256');
  for (const name of names) hash.update(name).update('\0').update(readFileSync(join(dir, name))).update('\0');
  // Hosts often redirect /index.html to /, and a saved redirect can't answer for a page.
  return { version: hash.digest('hex').slice(0, 12), files: names.map((name) => (name === 'index.html' ? '/' : `/${name}`)) };
}

/** Tells the built service worker which files to keep. */
export function writeOfflineFiles(dir: string): void {
  const worker = join(dir, 'sw.js');
  writeFileSync(worker, `self.APP=${JSON.stringify(offlineFiles(dir))};\n${readFileSync(worker, 'utf8')}`);
}

/** Cloudflare sends with every file the headers of this one, and doesn't serve it. */
export function writeHostHeaders(dir: string, headers: Readonly<Record<string, string>>): void {
  writeFileSync(join(dir, '_headers'), ['/*', ...Object.entries(headers).map(([name, value]) => `  ${name}: ${value}`), ''].join('\n'));
}
