import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stampedFiles } from './build/file-stamps.ts';
import { licenses } from './build/licenses.ts';
import { trainDelivery } from './build/train-files.ts';

// the one place the game's version is written: package.json (shown on the title, sent with a run)
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

const api = process.env.API_PROXY ?? 'http://127.0.0.1:8000';

export default defineConfig({
  plugins: [react(), stampedFiles(), trainDelivery(), licenses()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: {
    host: true,
    port: 5173,
    fs: {
      allow: [fileURLToPath(new URL('.', import.meta.url))],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.devcontainer/**'],
    },
    proxy: {
      '/api': { target: api },
      '/app/': { target: api, ws: true },
      '/tts/': { target: process.env.TTS_PROXY ?? api },
    },
  },
  // module workers (the speech model's: the ONNX runtime is an ES module that imports its own parts)
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2500,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/three/')) return 'three';
          if (id.includes('@dimforge/rapier3d')) return 'rapier';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
