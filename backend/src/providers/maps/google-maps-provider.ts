import { placeSchema, type Place, type PlaceSearchRequest } from '@wayfinder/shared';
import { z } from 'zod';
import {
  MAPS_TIMEOUT_MS,
  MAX_PLACE_RESULTS,
  PLACE_SEARCH_RADIUS_M,
} from '../../config/constants.js';
import type { MapsProvider } from './maps-provider.js';

const TEXT_SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText';

// Google bills by the most expensive field requested, so ask only for what is used.
const FIELD_MASK = [
  'places.id',
  'places.displayName',
  'places.formattedAddress',
  'places.location',
  'places.accessibilityOptions',
].join(',');

const textSearchSchema = z.object({
  places: z
    .array(
      z.object({
        id: z.string(),
        displayName: z.object({ text: z.string() }),
        formattedAddress: z.string().default(''),
        location: z.object({ latitude: z.number(), longitude: z.number() }),
        accessibilityOptions: z
          .object({ wheelchairAccessibleParking: z.boolean().optional() })
          .optional(),
      }),
    )
    .default([]),
});

export class GoogleMapsProvider implements MapsProvider {
  readonly source = 'google';

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async searchPlaces({ query, near }: PlaceSearchRequest): Promise<Place[]> {
    const response = await this.fetchFn(TEXT_SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': this.apiKey,
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: query,
        pageSize: MAX_PLACE_RESULTS,
        ...(near && {
          locationBias: {
            circle: {
              center: { latitude: near.lat, longitude: near.lng },
              radius: PLACE_SEARCH_RADIUS_M,
            },
          },
        }),
      }),
      signal: AbortSignal.timeout(MAPS_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`Google Places responded with HTTP ${response.status}`);

    const { places } = textSearchSchema.parse(await response.json());
    return places.map((p) =>
      placeSchema.parse({
        placeId: p.id,
        name: p.displayName.text,
        address: p.formattedAddress,
        location: { lat: p.location.latitude, lng: p.location.longitude },
        wheelchairAccessibleParking: p.accessibilityOptions?.wheelchairAccessibleParking ?? null,
      }),
    );
  }
}
