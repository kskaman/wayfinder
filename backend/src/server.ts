import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/client.js';
import { createMapsProvider } from './providers/maps/index.js';
import { logger } from './utils/logger.js';

const maps = createMapsProvider();
const server = createApp({ maps }).listen(env.PORT, '127.0.0.1', (error) => {
  if (error) {
    logger.fatal({ err: error }, 'API could not start');
    process.exit(1);
  }
  logger.info({ port: env.PORT, maps: maps.source }, 'API ready');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
