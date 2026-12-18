import { placeSearchRequestSchema } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { PlaceService } from '../services/place.service.js';
import { validate } from '../utils/validate.js';

export const createPlaceController = (places: PlaceService) => {
  const search: RequestHandler = async (req, res) => {
    res.json(await places.search(validate(placeSearchRequestSchema, req, 'body')));
  };
  return { search };
};
