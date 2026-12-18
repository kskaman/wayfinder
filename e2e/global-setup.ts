import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import setUpDatabase from '../backend/tests/helpers/global-setup.js';

/** Builds the real page, without map keys, and brings the test database up to date. */
export default async function globalSetup() {
  execSync('pnpm exec vite build --outDir ../e2e/dist --emptyOutDir --logLevel warn', {
    cwd: fileURLToPath(new URL('../frontend', import.meta.url)),
    env: { ...process.env, VITE_GOOGLE_MAPS_BROWSER_KEY: '', VITE_TOMTOM_BROWSER_KEY: '' },
    stdio: 'inherit',
  });
  await setUpDatabase();
}
