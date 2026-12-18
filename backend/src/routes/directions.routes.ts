import { Router } from 'express';
import { createDirectionsController } from '../controllers/directions.controller.js';
import { mapsRateLimit } from '../middleware/rate-limit.js';
import type { DirectionsService } from '../services/directions.service.js';

/** A POST for the same reason as place search: locations stay out of URLs and logs. */
export const directionsRoutes = (directions: DirectionsService) =>
  Router().post('/', mapsRateLimit(), createDirectionsController(directions).getDirections);
