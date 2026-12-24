import { vi } from 'vitest';

/** A browser that can get notices, as the app sees it. `endpoint` is the address it already has, if any; `answer` is what the person says when asked, and `shown` how many are on its screen. */
export function fakeDevice({ endpoint = null, permission = 'default', answer = 'granted' }: { endpoint?: string | null; permission?: NotificationPermission; answer?: NotificationPermission } = {}) {
  const device = { endpoint, permission, answer, asked: 0, made: 0, key: null as unknown, shown: 0 };
  const subscription = () => (device.endpoint === null ? null : {
    endpoint: device.endpoint, toJSON: () => ({ endpoint: device.endpoint, keys: { p256dh: 'Bkey', auth: 'secret' } }),
    unsubscribe: () => { device.endpoint = null; return Promise.resolve(true); },
  });
  const registration = { getNotifications: () => Promise.resolve(Array.from({ length: device.shown }, () => ({ close: () => { device.shown -= 1; } }))), pushManager: {
    getSubscription: () => Promise.resolve(subscription()),
    subscribe: ({ applicationServerKey }: { applicationServerKey: unknown }) => {
      device.made += 1;
      device.key = applicationServerKey;
      device.endpoint = `https://web.push.apple.com/new-${String(device.made)}`;
      return Promise.resolve(subscription());
    },
  } };
  vi.stubEnv('VITE_PUSH_PUBLIC_KEY', 'public-key');
  vi.stubGlobal('PushManager', () => undefined);
  vi.stubGlobal('Notification', { get permission() { return device.permission; }, requestPermission: () => { device.asked += 1; device.permission = device.answer; return Promise.resolve(device.answer); } });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(registration), getRegistration: () => Promise.resolve(registration) } });
  return device;
}

export function takeDeviceAway() {
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Reflect.deleteProperty(navigator, 'standalone');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
}
