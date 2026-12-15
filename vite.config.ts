import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

const API_TARGET = `http://127.0.0.1:${process.env.PORT ?? '4747'}`;

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist/client',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    // La CSP n’autorise que `font-src 'self'` : les polices restent des fichiers, jamais des URL data:.
    assetsInlineLimit: (file) => (/\.woff2?$/i.test(file) ? false : undefined),
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // Le serveur refuse tout Host/Origin autre que le sien : le proxy de développement les réécrit (le serveur reste inchangé).
    proxy: { '/api': { target: API_TARGET, changeOrigin: true, headers: { Origin: API_TARGET } } },
  },
  preview: { host: '127.0.0.1', port: 5174 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 180_000,
    hookTimeout: 30_000,
  },
});
