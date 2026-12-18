import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import * as schema from './schema.js';

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 5_000,
});
// Without a listener, a dropped idle connection would crash the process.
pool.on('error', (err) => logger.error({ err }, 'Idle database connection failed'));

export const db = drizzle(pool, { schema });
