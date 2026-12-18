import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

/** Tests always use their own database, whatever .env points at. */
export function toTestDatabase(name: 'DATABASE_URL' | 'MIGRATION_DATABASE_URL') {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env first.`);
  const url = new URL(value);
  url.pathname = '/wayfinder_test';
  return url.toString();
}

process.env.NODE_ENV = 'test';
// Never let a test spend money at Google.
process.env.MAPS_PROVIDER = 'simulated';
process.env.DATABASE_URL = toTestDatabase('DATABASE_URL');
