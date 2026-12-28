/** Calls `onReady` when a new version is installed and waiting. It takes over only if the person accepts. */
export function watchForUpdate(
  registration: ServiceWorkerRegistration,
  workers: ServiceWorkerContainer,
  onReady: (update: () => void) => void,
  reload: () => void,
): void {
  const offer = (worker: ServiceWorker) => {
    onReady(() => {
      workers.addEventListener('controllerchange', reload, { once: true });
      worker.postMessage('update');
    });
  };
  if (registration.waiting !== null && workers.controller !== null) offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker?.addEventListener('statechange', () => {
      // With no controller this is the first install, and the page already runs this version.
      if (worker.state === 'installed' && workers.controller !== null) offer(worker);
    });
  });
}

/** Makes the app open with no connection. Only in the built app: in development it would serve old files. */
export async function startServiceWorker(onReady: (update: () => void) => void): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.register('/sw.js');
  watchForUpdate(registration, navigator.serviceWorker, onReady, () => { location.reload(); });
  // An installed app can stay open for days, and the browser only checks when a page loads.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void registration.update().catch(() => undefined);
  });
}
