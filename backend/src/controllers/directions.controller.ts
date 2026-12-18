import { directionsRequestSchema } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { DirectionsService } from '../services/directions.service.js';
import { validate } from '../utils/validate.js';

export const createDirectionsController = (directions: DirectionsService) => {
  const getDirections: RequestHandler = async (req, res) => {
    res.json(await directions.getDirections(validate(directionsRequestSchema, req, 'body')));
  };
  return { getDirections };
};
