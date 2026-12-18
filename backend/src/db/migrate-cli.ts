import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runMigrations } from './migrate.js';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('MIGRATION_DATABASE_URL is not set. Copy .env.example to .env first.');

await runMigrations(url);
console.log('Database is up to date.');
