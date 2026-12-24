import { defineConfig, devices } from '@playwright/test';

const URL = 'http://127.0.0.1:5273';
const CHROME = { ...devices['Desktop Chrome'], locale: 'es-CO', timezoneId: 'America/Bogota' };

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
  ],
  webServer: { command: 'pnpm build && pnpm preview', url: URL },
});
