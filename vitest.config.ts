import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { plugins: [react()], test: { name: 'app', environment: 'jsdom', env: { VITE_SUPABASE_URL: 'http://127.0.0.1:1', VITE_SUPABASE_ANON_KEY: 'test' }, include: ['src/**/__tests__/**/*.test.{ts,tsx}'], setupFiles: ['src/test/setup.ts'] } },
      { test: { name: 'node', environment: 'node', include: ['scripts/**/__tests__/**/*.test.ts', 'supabase/functions/**/__tests__/**/*.test.ts'] } },
      { test: { name: 'integration', environment: 'node', include: ['integration/**/*.int.test.ts'], testTimeout: 20_000 } },
    ],
  },
});
