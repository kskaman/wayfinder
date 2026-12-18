import type { DataSource, Place, PlaceSearchRequest } from '@wayfinder/shared';

/**
 * The only way the rest of the backend reaches map data. Nothing outside
 * providers/maps knows which vendor is in use.
 */
export interface MapsProvider {
  readonly source: DataSource;
  searchPlaces(request: PlaceSearchRequest): Promise<Place[]>;
}
