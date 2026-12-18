import { placeSchema, type Place, type PlaceSearchRequest } from '@wayfinder/shared';
import { z } from 'zod';
import { MAPS_TIMEOUT_MS, MAX_PLACE_RESULTS } from '../../config/constants.js';
import type { MapsProvider } from './maps-provider.js';

const SEARCH_URL = 'https://api.tomtom.com/search/2/search';

const searchSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      // Absent when the result is a street or an address instead of a business.
      poi: z.object({ name: z.string() }).optional(),
      address: z.object({ freeformAddress: z.string() }),
      position: z.object({ lat: z.number(), lon: z.number() }),
    }),
  ),
});

export class TomTomMapsProvider implements MapsProvider {
  readonly source = 'tomtom';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async searchPlaces({ query, near }: PlaceSearchRequest): Promise<Place[]> {
    // TomTom takes the key in the URL, so the URL must never be logged or put in an error.
    const url = new URL(`${SEARCH_URL}/${encodeURIComponent(query)}.json`);
    url.searchParams.set('key', this.apiKey);
    url.searchParams.set('limit', String(MAX_PLACE_RESULTS));
    if (near) {
      // Without a radius this ranks nearby places first but still allows distant ones.
      url.searchParams.set('lat', String(near.lat));
      url.searchParams.set('lon', String(near.lng));
    }

    const response = await this.fetchFn(url, { signal: AbortSignal.timeout(MAPS_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`TomTom Search responded with HTTP ${response.status}`);

    const { results } = searchSchema.parse(await response.json());
    return results.map(({ id, poi, address, position }) =>
      placeSchema.parse({
        placeId: id,
        name: poi?.name ?? address.freeformAddress,
        address: poi ? address.freeformAddress : '',
        location: { lat: position.lat, lng: position.lon },
        // This search does not report accessibility, so it is unknown, not "no".
        wheelchairAccessibleParking: null,
      }),
    );
  }
}
