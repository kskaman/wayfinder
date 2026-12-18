import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRateLimit } from './middleware/rate-limit.js';
import { requestLogger } from './middleware/request-logger.js';
import type { MapsProvider } from './providers/maps/index.js';
import { apiRoutes } from './routes/index.js';
import { DirectionsService } from './services/directions.service.js';
import { PlaceService } from './services/place.service.js';

/** The maps provider is passed in, so tests can swap it. */
export function createApp({ maps }: { maps: MapsProvider }) {
  const app = express();

  app.use(requestLogger);
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use(
    '/api/v1',
    apiRateLimit(),
    apiRoutes({
      places: new PlaceService(maps),
      directions: new DirectionsService(maps),
      mapsProvider: maps.source,
    }),
  );

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
