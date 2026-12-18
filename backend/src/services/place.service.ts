import type { PlaceSearchRequest, PlaceSearchResponse } from '@wayfinder/shared';
import type { MapsProvider } from '../providers/maps/index.js';
import { AppError } from '../utils/app-error.js';

export class PlaceService {
  constructor(private readonly maps: MapsProvider) {}

  async search(request: PlaceSearchRequest): Promise<PlaceSearchResponse> {
    try {
      return { source: this.maps.source, places: await this.maps.searchPlaces(request) };
    } catch (cause) {
      // Covers timeouts, network failures and responses in an unexpected shape.
      throw new AppError('MAPS_UNAVAILABLE', 'Place search is unavailable right now.', { cause });
    }
  }
}
