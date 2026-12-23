import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { plugins: [react()], test: { name: 'app', environment: 'jsdom', include: ['src/**/__tests__/**/*.test.{ts,tsx}'], setupFiles: ['src/test/setup.ts'] } },
      { test: { name: 'node', environment: 'node', include: ['scripts/**/__tests__/**/*.test.ts', 'supabase/functions/**/__tests__/**/*.test.ts'] } },
    ],
  },
});
