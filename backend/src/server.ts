import { TOOLS } from './agent/tools.js';
import { createApp } from './app.js';
import { DAY_MS } from './config/constants.js';
import { env } from './config/env.js';
import { pool } from './db/client.js';
import { tripModel } from './models/trip.model.js';
import { createAiProvider } from './providers/ai/index.js';
import { createMapsProvider } from './providers/maps/index.js';
import { logger } from './utils/logger.js';

const maps = createMapsProvider();
const ai = createAiProvider();
const server = createApp({ maps, ai }).listen(env.PORT, '127.0.0.1', (error) => {
  if (error) {
    logger.fatal({ err: error }, 'API could not start');
    process.exit(1);
  }
  logger.info({ port: env.PORT, maps: maps.source, ai: ai?.model ?? 'off' }, 'API ready');
});

ai?.warmUp?.(TOOLS).catch((err: unknown) => {
  logger.warn({ err }, 'Could not warm up the AI, so the first plan may be slow');
});

const clearExpiredCoordinates = () =>
  tripModel.clearExpiredCoordinates().catch((err: unknown) => {
    logger.error({ err }, 'Could not clear expired coordinates');
  });
void clearExpiredCoordinates();
setInterval(() => void clearExpiredCoordinates(), DAY_MS).unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void pool.end()));
}
