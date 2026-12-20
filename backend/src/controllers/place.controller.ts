import { placeSearchRequestSchema } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { PlaceService } from '../services/place.service.js';
import { validate } from '../utils/validate.js';

export const createPlaceController = (places: PlaceService) => {
  const search: RequestHandler = async (req, res) => {
    const request = validate(placeSearchRequestSchema, req, 'body');
    res.json(await places.searchForUser(res.locals.userId, request));
  };
  return { search };
};
