import type { DataSource } from '@wayfinder/shared';
import { Router } from 'express';
import { createConfigController } from '../controllers/config.controller.js';
import { getHealth } from '../controllers/health.controller.js';
import { startSession } from '../controllers/session.controller.js';
import { requireSession } from '../middleware/require-session.js';
import type { DirectionsService } from '../services/directions.service.js';
import type { PlaceService } from '../services/place.service.js';
import { directionsRoutes } from './directions.routes.js';
import { placeRoutes } from './place.routes.js';
import { tripRoutes } from './trip.routes.js';

type ApiDependencies = {
  places: PlaceService;
  directions: DirectionsService;
  mapsProvider: DataSource;
};

export const apiRoutes = ({ places, directions, mapsProvider }: ApiDependencies) =>
  Router()
    .get('/health', getHealth)
    .get('/config', createConfigController(mapsProvider).getConfig)
    .post('/sessions', startSession)
    // Everything below needs a session.
    .use(requireSession)
    .use('/places', placeRoutes(places))
    .use('/directions', directionsRoutes(directions))
    .use('/trips', tripRoutes());
