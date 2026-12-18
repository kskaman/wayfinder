import { Router } from 'express';
import {
  createSaveTrip,
  deleteAllTrips,
  deleteTrip,
  getTrip,
  listTrips,
  updateTrip,
} from '../controllers/trip.controller.js';
import type { PlanService } from '../services/plan.service.js';

export const tripRoutes = (plans: PlanService) =>
  Router()
    .get('/', listTrips)
    .post('/', createSaveTrip(plans))
    .delete('/', deleteAllTrips)
    .get('/:tripId', getTrip)
    .patch('/:tripId', updateTrip)
    .delete('/:tripId', deleteTrip);
