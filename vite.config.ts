import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { writeOfflineFiles } from './scripts/offline-files.ts';

const dist = fileURLToPath(new URL('dist', import.meta.url));

export default defineConfig({
  plugins: [react(), { name: 'offline-files', apply: 'build', closeBundle: () => { writeOfflineFiles(dist); } }],
  build: {
    rolldownOptions: {
      input: { index: 'index.html', sw: 'src/sw.ts' },
      // The service worker needs a fixed address: a renamed one would never replace the old.
      output: { entryFileNames: (chunk) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  server: { host: '127.0.0.1', port: 5273, strictPort: true },
  preview: { host: '127.0.0.1', port: 5273, strictPort: true },
});
