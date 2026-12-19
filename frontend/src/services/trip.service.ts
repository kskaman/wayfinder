import {
  tripDetailSchema,
  tripListResponseSchema,
  tripSchema,
  type SaveProgressRequest,
  type SaveTripRequest,
  type UpdateTripRequest,
} from '@wayfinder/shared';
import { apiClient } from './api-client';

export const listTrips = () => apiClient.get('/trips', tripListResponseSchema);
export const saveTrip = (body: SaveTripRequest) => apiClient.post('/trips', tripSchema, body);
export const getTrip = (tripId: string) => apiClient.get(`/trips/${tripId}`, tripDetailSchema);
export const updateTrip = ({ tripId, ...body }: UpdateTripRequest & { tripId: string }) =>
  apiClient.patch(`/trips/${tripId}`, tripSchema, body);
export const changeTrip = ({ tripId, ...body }: SaveTripRequest & { tripId: string }) =>
  apiClient.put(`/trips/${tripId}/plan`, tripSchema, body);
export const saveProgress = ({ tripId, ...body }: SaveProgressRequest & { tripId: string }) =>
  apiClient.put(`/trips/${tripId}/progress`, tripSchema, body);
export const deleteTrip = (tripId: string) => apiClient.delete(`/trips/${tripId}`);
export const deleteAllTrips = () => apiClient.delete('/trips');
