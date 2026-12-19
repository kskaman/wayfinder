import {
  saveProgressRequestSchema,
  saveTripRequestSchema,
  tripParamsSchema,
  updateTripRequestSchema,
  type TripListResponse,
} from '@wayfinder/shared';
import type { RequestHandler } from 'express';
import type { PlanService } from '../services/plan.service.js';
import { tripService } from '../services/trip.service.js';
import { validate } from '../utils/validate.js';

/** The only place a trip is saved, and only the user's own click gets here. */
export const createSaveTrip =
  (plans: PlanService): RequestHandler =>
  async (req, res) => {
    const body = validate(saveTripRequestSchema, req, 'body');
    res.status(201).json(await plans.confirm(res.locals.userId, body));
  };

/** Also needs the user's own click. Repeating it changes nothing more. */
export const createChangeTrip =
  (plans: PlanService): RequestHandler =>
  async (req, res) => {
    const { tripId } = validate(tripParamsSchema, req, 'params');
    const body = validate(saveTripRequestSchema, req, 'body');
    res.json(await plans.confirmChange(res.locals.userId, tripId, body));
  };

export const listTrips: RequestHandler = async (_req, res) => {
  res.json({ trips: await tripService.list(res.locals.userId) } satisfies TripListResponse);
};

export const getTrip: RequestHandler = async (req, res) => {
  const { tripId } = validate(tripParamsSchema, req, 'params');
  res.json(await tripService.get(res.locals.userId, tripId));
};

export const updateTrip: RequestHandler = async (req, res) => {
  const { tripId } = validate(tripParamsSchema, req, 'params');
  const body = validate(updateTripRequestSchema, req, 'body');
  res.json(await tripService.updateStatus(res.locals.userId, tripId, body));
};

export const saveProgress: RequestHandler = async (req, res) => {
  const { tripId } = validate(tripParamsSchema, req, 'params');
  const body = validate(saveProgressRequestSchema, req, 'body');
  res.json(await tripService.saveProgress(res.locals.userId, tripId, body));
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
