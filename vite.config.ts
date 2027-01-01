import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

import { writeHostHeaders, writeOfflineFiles } from './scripts/offline-files.ts';

const dist = fileURLToPath(new URL('dist', import.meta.url));

/** What the host of the app has to send with every file (docs/owner-runbook.md). `pnpm preview` sends it too, so the tests in a browser run with it. */
const hostHeaders = (database: string) => ({
  'content-security-policy': [
    "default-src 'self'", `connect-src 'self' ${database}`, "img-src 'self' data: blob:", "media-src 'self' blob:",
    "script-src 'self' https://challenges.cloudflare.com", 'frame-src https://challenges.cloudflare.com',
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
  'permissions-policy': 'camera=(self), geolocation=(), microphone=(self), payment=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
});

export default defineConfig(({ mode }) => {
  const headers = hostHeaders(loadEnv(mode, process.cwd())['VITE_SUPABASE_URL'] ?? '');
  return {
    plugins: [react(), {
      name: 'files-for-the-host',
      apply: 'build',
      closeBundle: () => {
        writeOfflineFiles(dist);
        writeHostHeaders(dist, headers);
      },
    }],
    build: {
      rolldownOptions: {
        input: { index: 'index.html', sw: 'src/sw.ts' },
        // The service worker needs a fixed address: a renamed one would never replace the old.
        output: { entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
      },
    },
    server: { host: '127.0.0.1', port: 5273, strictPort: true },
    preview: { host: '127.0.0.1', port: 5273, strictPort: true, headers },
  };
});
