import { expect, test } from '@playwright/test';

import { removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen } from './helpers.ts';

test.afterAll(removeInvited);

test('it offers to tell on this device', async ({ page, browserName }) => {
  // How the app knows an iPhone, that has to install it first. On Linux, the engine of Safari doesn't say it.
  if (browserName === 'webkit') await page.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { value: false }); });
  await arriveSignedIn(page, 'Ana');
  await page.goto('/notices');
  await expect(page.getByRole('heading', { name: '¿Te avisamos en este dispositivo?' })).toBeVisible();
  await checkScreen(page, 'offering the notices of the phone');
  await page.getByRole('link', { name: 'Elegir qué me avisa' }).click();
  await expect(page.getByLabel('Desde')).toHaveValue('21:00');
  await checkScreen(page, 'choosing the quiet hours');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByRole('button', { name: 'Ahora no' }).click();
  await page.reload();
  await expect(page.getByText(/^Aún no hay avisos/)).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Te avisamos en este dispositivo?' })).toBeHidden();
});

test('what arrives opens where it is solved', async ({ page, context, baseURL, browserName }) => {
  test.skip(browserName === 'webkit', 'only the tools of Chrome can put a message in the hands of the service worker');
  await arriveSignedIn(page, 'Ana');
  // A service worker gets messages once it is installed, and only sends a page somewhere if it was there when the page loaded.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();

  // The browser of the tests has no push service and never lets a page show notices. Its own tools put the message
  // in the hands of the service worker, and this writes down what it asks to show.
  const [worker] = context.serviceWorkers();
  if (worker === undefined) throw new Error('the app has no service worker');
  await worker.evaluate(() => {
    const { registration } = globalThis as unknown as { registration: ServiceWorkerRegistration };
    registration.showNotification = (title, options) => { Reflect.set(globalThis, 'shown', { title, ...options }); return Promise.resolve(); };
  });
  const tools = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    tools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { if (registrations[0] !== undefined) resolve(registrations[0].registrationId); });
  });
  await tools.send('ServiceWorker.enable');
  const [title, body, url, tag] = ['Una prueba llegó a su límite', 'Ábrela y apaga los anuncios.', '/radar?list=tests', 'limit:1'];
  await tools.send('ServiceWorker.deliverPushMessage', { origin: baseURL ?? '', registrationId: await registered, data: JSON.stringify({ title, body, url, tag }) });
  await expect.poll(() => worker.evaluate(() => Reflect.get(globalThis, 'shown') as unknown)).toEqual({ title, body, tag, renotify: true, icon: '/icon-192.png', data: url });

  await worker.evaluate((data) => {
    dispatchEvent(Object.assign(new Event('notificationclick'), { notification: { data, close: () => undefined }, waitUntil: () => undefined }));
  }, url);
  await expect(page).toHaveURL(url);
  expect(context.pages()).toHaveLength(1);
});
