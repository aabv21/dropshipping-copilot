/// <reference lib="webworker" />
export {}; // a module, so `self` below is this file's own

// Keeps a copy of the app's own files so it opens with no connection. A person's data never passes through here:
// it comes from another address and is kept by offlineCache.ts.
declare const self: ServiceWorkerGlobalScope & { APP: { version: string; files: string[] } };

const PREFIX = 'app-';
// Written at the top of this file by the build (scripts/offline-files.ts).
const { version, files } = self.APP;
const name = PREFIX + version;

/** All of them or none: with one missing, the app would open blank. If it fails, the browser tries again later. */
async function keepFiles(): Promise<void> {
  // `reload` skips the browser's own cache, which could still hold the previous version.
  const answers = await Promise.all(files.map(async (file) => ({ file, answer: await fetch(new Request(file, { cache: 'reload' })) })));
  for (const { file, answer } of answers) {
    // While a version is being published, the host may not have a file yet, and it answers with the page as if it were that file.
    if (!answer.ok || (file !== '/' && answer.headers.get('content-type')?.startsWith('text/html') === true)) throw new Error(`${file} isn't there yet`);
  }
  const cache = await caches.open(name);
  await Promise.all(answers.map(({ file, answer }) => cache.put(file, answer)));
}

self.addEventListener('install', (event) => { event.waitUntil(keepFiles()); });

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((old) => old.startsWith(PREFIX) && old !== name).map((old) => caches.delete(old)))));
});

self.addEventListener('message', (event) => {
  if (event.data === 'update') void self.skipWaiting();
});

// A notice of the phone, as supabase/functions/_shared/push/words.ts writes it.
self.addEventListener('push', (event) => {
  if (event.data === null) return;
  const { title, body, url, tag } = event.data.json() as { title: string; body: string; url: string; tag: string };
  // One takes the place of another about the same, and `renotify` says it aloud again: near the limit and at the limit aren't the same news.
  const options = { body, tag, renotify: true, icon: '/icon-192.png', data: url };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data as string;
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(async ([open]) => {
    // The app that is already open goes there, instead of opening a second one.
    if (open === undefined) await self.clients.openWindow(url);
    else await (await open.navigate(url))?.focus();
  }));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Every address of the app is the same page.
  const wanted = request.mode === 'navigate' ? '/' : request;
  // `ignoreVary`: a host that answers "Vary: Origin" would make every script miss its saved copy.
  event.respondWith(caches.open(name).then((cache) => cache.match(wanted, { ignoreVary: true })).then((saved) => saved ?? fetch(request)));
});
