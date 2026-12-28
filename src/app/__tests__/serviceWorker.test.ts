import { expect, test, vi } from 'vitest';

import { watchForUpdate } from '../serviceWorker.ts';

class Worker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  finish() {
    this.state = 'installed';
    this.dispatchEvent(new Event('statechange'));
  }
}
class Registration extends EventTarget {
  waiting: Worker | null = null;
  installing: Worker | null = null;
}
const container = (controlled: boolean) => Object.assign(new EventTarget(), { controller: controlled ? {} : null }) as unknown as ServiceWorkerContainer;
const watch = (registration: Registration, workers: ServiceWorkerContainer, onReady: (update: () => void) => void, reload = vi.fn()) => {
  watchForUpdate(registration as unknown as ServiceWorkerRegistration, workers, onReady, reload);
  return reload;
};

test('the first install is not an update', () => {
  const registration = new Registration();
  const onReady = vi.fn();
  watch(registration, container(false), onReady);
  registration.installing = new Worker();
  registration.dispatchEvent(new Event('updatefound'));
  registration.installing.finish();
  expect(onReady).not.toHaveBeenCalled();
});

test('a new version waits: the page reloads only after the person accepts it', () => {
  const registration = new Registration();
  const workers = container(true);
  const onReady = vi.fn<(update: () => void) => void>();
  const reload = watch(registration, workers, onReady);
  const worker = new Worker();
  registration.installing = worker;
  registration.dispatchEvent(new Event('updatefound'));
  worker.finish();
  expect(onReady).toHaveBeenCalledOnce();
  workers.dispatchEvent(new Event('controllerchange'));
  expect(reload).not.toHaveBeenCalled();

  onReady.mock.calls[0]?.[0]();
  expect(worker.postMessage).toHaveBeenCalledWith('update');
  workers.dispatchEvent(new Event('controllerchange'));
  expect(reload).toHaveBeenCalledOnce();
});

test('a version left waiting from the last visit is offered again', () => {
  const registration = new Registration();
  registration.waiting = new Worker();
  const onReady = vi.fn();
  watch(registration, container(true), onReady);
  expect(onReady).toHaveBeenCalledOnce();
});
