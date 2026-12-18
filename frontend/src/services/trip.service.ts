import { tripListResponseSchema, tripSchema, type SaveTripRequest } from '@wayfinder/shared';
import { apiClient } from './api-client';

export const listTrips = () => apiClient.get('/trips', tripListResponseSchema);
export const saveTrip = (body: SaveTripRequest) => apiClient.post('/trips', tripSchema, body);
export const deleteTrip = (tripId: string) => apiClient.delete(`/trips/${tripId}`);
export const deleteAllTrips = () => apiClient.delete('/trips');
