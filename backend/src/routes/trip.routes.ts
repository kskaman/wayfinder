import { Router } from 'express';
import { deleteAllTrips, deleteTrip, listTrips } from '../controllers/trip.controller.js';

export const tripRoutes = () =>
  Router().get('/', listTrips).delete('/', deleteAllTrips).delete('/:tripId', deleteTrip);
