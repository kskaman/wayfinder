import { Router } from 'express';
import {
  createChangeTrip,
  createSaveTrip,
  deleteAllTrips,
  deleteTrip,
  getTrip,
  listTrips,
  saveProgress,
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
    .put('/:tripId/plan', createChangeTrip(plans))
    .put('/:tripId/progress', saveProgress)
    .delete('/:tripId', deleteTrip);
