import { placeSearchResponseSchema, type PlaceSearchRequest } from '@wayfinder/shared';
import { apiClient } from './api-client';

export const searchPlaces = (request: PlaceSearchRequest) =>
  apiClient.post('/places/search', placeSearchResponseSchema, request);
