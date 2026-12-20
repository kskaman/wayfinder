import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { TripAgent } from './agent/trip-agent.js';
import { errorHandler, notFound } from './middleware/error-handler.js';
import { apiRateLimit } from './middleware/rate-limit.js';
import { requestLogger } from './middleware/request-logger.js';
import type { AiProvider } from './providers/ai/index.js';
import type { MapsProvider } from './providers/maps/index.js';
import { apiRoutes } from './routes/index.js';
import { DirectionsService } from './services/directions.service.js';
import { PlanService } from './services/plan.service.js';
import { TripPlannerService } from './services/trip-planner.service.js';
import { PlaceService } from './services/place.service.js';

type Providers = {
  maps: MapsProvider;
  /** null switches planning by text off. */
  ai: AiProvider | null;
};

/** The outside services are passed in, so tests can swap them. */
export function createApp({ maps, ai }: Providers) {
  const places = new PlaceService(maps);
  const directions = new DirectionsService(maps);
  const agent = ai && new TripAgent(ai, places);
  const plans = new PlanService(agent, new TripPlannerService(directions), places, maps.source);

  const app = express();
  // Requests arrive through proxies on this computer: the page's server, and Tailscale Serve for a
  // phone. They name the device that sent a request, so each device gets its own rate limit.
  app.set('trust proxy', 'loopback');

  app.use(requestLogger);
  app.use(helmet());
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use('/api/v1', apiRateLimit(), apiRoutes({ places, directions, plans }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
