import { tripParamsSchema, type TripListResponse } from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import { tripService } from '../services/trip.service.js';
import { validate } from '../utils/validate.js';

export const listTrips: RequestHandler = async (_req, res) => {
  res.json({ trips: await tripService.list(res.locals.userId) } satisfies TripListResponse);
};

export const deleteTrip: RequestHandler = async (req, res) => {
  const { tripId } = validate(tripParamsSchema, req, 'params');
  await tripService.remove(res.locals.userId, tripId);
  res.status(204).end();
};

export const deleteAllTrips: RequestHandler = async (_req, res) => {
  await tripService.removeAll(res.locals.userId);
  res.status(204).end();
};
