import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:5273';
const HERE = { locale: 'es-CO', timezoneId: 'America/Bogota' };
// A camera that isn't there, a picture that moves, and a yes to every question: this browser has no window to ask in. Only Chrome knows these words.
const CAMERA = { launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } };
const CHROME = { ...devices['Desktop Chrome'], ...HERE, ...CAMERA };

// The built app, not the development server: only the built one has the service worker.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/setup.ts',
  fullyParallel: true,
  forbidOnly: process.env['CI'] !== undefined,
  // No retries: a test that passes the second time is hiding something.
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: 'line',
  use: { baseURL: URL, actionTimeout: 10_000, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...CHROME, viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', use: { ...CHROME, viewport: { width: 1280, height: 800 } } },
    // Every browser of an iPhone is Safari inside. It takes three times as long to look at each screen.
    { name: 'safari', timeout: 120_000, use: { ...devices['iPhone 15'], ...HERE } },
  ],
  // The key of the example in RFC 8291: enough for the app to offer the notices of the phone.
  webServer: { command: 'pnpm build && pnpm preview', url: URL, env: { VITE_PUSH_PUBLIC_KEY: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' } },
});
