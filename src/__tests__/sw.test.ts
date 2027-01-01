import { afterEach, expect, test, vi } from 'vitest';

const FILES = ['/', '/assets/app-1.js'];

/** Installs the service worker with a host that answers each file with this type, and says what is kept. */
async function install(types: Record<string, string>) {
  const kept: string[] = [];
  vi.stubGlobal('caches', { open: () => Promise.resolve({ put: (file: string) => { kept.push(file); return Promise.resolve(); } }) });
  vi.stubGlobal('fetch', ({ file }: { file: string }) => {
    const type = types[file];
    return Promise.resolve(new Response('', type === undefined ? { status: 404 } : { headers: { 'content-type': type } }));
  });
  vi.stubGlobal('Request', class { file: string; constructor(file: string) { this.file = file; } });
  vi.stubGlobal('APP', { version: '1', files: FILES });
  vi.resetModules();
  const listen = vi.spyOn(self, 'addEventListener').mockImplementation(() => undefined);
  await import('../sw.ts');
  const start = listen.mock.calls.find(([kind]) => (kind as string) === 'install')?.[1] as unknown as (event: { waitUntil: (work: Promise<void>) => void }) => void;
  let work = Promise.resolve();
  start({ waitUntil: (given) => { work = given; } });
  return { done: await work.then(() => true, () => false), kept };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

test('keeps every file of the app', async () => {
  expect(await install({ '/': 'text/html; charset=utf-8', '/assets/app-1.js': 'text/javascript' })).toEqual({ done: true, kept: FILES });
});

test.each([['with the page', { '/assets/app-1.js': 'text/html; charset=utf-8' }], ['that it isn\'t there', {}]])('a file that the host doesn\'t have yet, and answers %s, leaves nothing kept: it is tried again later', async (_what, types) => {
  expect(await install({ '/': 'text/html; charset=utf-8', ...types })).toEqual({ done: false, kept: [] });
});
