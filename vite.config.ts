import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'include-project-license',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'LICENSE.txt',
          source: readFileSync('LICENSE', 'utf8'),
        });
      },
    },
  ],
  base: './',
  build: {
    target: 'chrome116',
    rollupOptions: {
      input: {
        popup: resolve('popup.html'),
        recordings: resolve('recordings.html'),
        settings: resolve('settings.html'),
        privacy: resolve('privacy.html'),
        offscreen: resolve('offscreen.html'),
        'service-worker': resolve('src/background/service-worker.ts'),
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
});
