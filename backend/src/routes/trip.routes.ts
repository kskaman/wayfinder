import { Router } from 'express';
import {
  createSaveTrip,
  deleteAllTrips,
  deleteTrip,
  listTrips,
} from '../controllers/trip.controller.js';
import type { PlanService } from '../services/plan.service.js';

export const tripRoutes = (plans: PlanService) =>
  Router()
    .get('/', listTrips)
    .post('/', createSaveTrip(plans))
    .delete('/', deleteAllTrips)
    .delete('/:tripId', deleteTrip);
