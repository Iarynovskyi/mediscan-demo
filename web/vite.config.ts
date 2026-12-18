/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import deploy from './deploy.config.json';

const api = process.env.API_URL ?? deploy.apiOrigin;
const remote = !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(api);

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: 'localhost',
    proxy: {
      '/api': {
        target: api,
        changeOrigin: remote,
        xfwd: true,
        secure: true,
        headers: process.env.PROXY_SECRET ? { 'x-proxy-auth': process.env.PROXY_SECRET } : undefined,
      },
    },
  },
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
