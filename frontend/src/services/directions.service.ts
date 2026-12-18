import { directionsResponseSchema, type Coordinates } from '@wayfinder/shared';
import { apiClient } from './api-client';

/** Sends the driver's position, so it is only called when a new route is needed. */
export async function getRoute(origin: Coordinates, stops: { location: Coordinates }[]) {
  const response = await apiClient.post('/directions', directionsResponseSchema, {
    origin,
    // Parking was already checked when the trip was planned.
    stops: stops.map(({ location }) => ({ location, wheelchairAccessibleParking: null })),
  });
  return response.route;
}
