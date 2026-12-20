import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// One .env file at the repository root serves both apps. Only VITE_ values reach the browser.
const envDir = '..';

export default defineConfig(({ mode }) => {
  const { PORT = '3001' } = loadEnv(mode, envDir, 'PORT');
  return {
    envDir,
    plugins: [react(), tailwindcss()],
    server: {
      port: 5180,
      strictPort: true,
      // A phone can open the app through Tailscale Serve, which keeps its own address. See the README.
      allowedHosts: ['.ts.net'],
      // Same origin for page and API, so the session cookie works without CORS.
      proxy: { '/api': `http://127.0.0.1:${PORT}` },
    },
    // MapLibre's worker is a module with its own imports.
    worker: { format: 'es' },
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.{ts,tsx}'],
      // Tests must never load a real map.
      env: { VITE_TOMTOM_BROWSER_KEY: '' },
    },
  };
});
