import { Router } from 'express';
import { createPlaceController } from '../controllers/place.controller.js';
import { placeSearchRateLimit } from '../middleware/rate-limit.js';
import type { PlaceService } from '../services/place.service.js';

/** Search is a POST so the query and location stay out of URLs and access logs. */
export const placeRoutes = (places: PlaceService) =>
  Router().post('/search', placeSearchRateLimit(), createPlaceController(places).search);
