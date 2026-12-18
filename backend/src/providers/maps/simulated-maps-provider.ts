import type { Place, PlaceSearchRequest } from '@wayfinder/shared';
import { MAX_PLACE_RESULTS } from '../../config/constants.js';
import type { MapsProvider } from './maps-provider.js';

type SimulatedPlace = { place: Place; tags: string[] };

const simulated = (
  id: string,
  name: string,
  lat: number,
  lng: number,
  wheelchairAccessibleParking: boolean | null,
  tags: string[],
): SimulatedPlace => ({
  place: {
    placeId: `simulated:${id}`,
    name,
    address: 'Simulated address',
    location: { lat, lng },
    wheelchairAccessibleParking,
  },
  tags,
});

/** Invented places for development and tests. None of these exist. */
const PLACES: SimulatedPlace[] = [
  simulated('mall-north', 'Sample Mall North', 47.571, -52.741, true, ['mall', 'shopping']),
  simulated('mall-south', 'Sample Mall South', 47.532, -52.752, null, ['mall', 'shopping']),
  simulated('fuel-1', 'Sample Fuel Stop', 47.558, -52.728, true, ['gas', 'fuel', 'petrol']),
  simulated('coffee-1', 'Sample Coffee House', 47.563, -52.712, true, ['coffee', 'cafe']),
  simulated('coffee-2', 'Sample Corner Cafe', 47.549, -52.735, false, ['coffee', 'cafe']),
  simulated('pharmacy-1', 'Sample Pharmacy', 47.566, -52.733, null, ['pharmacy', 'drugstore']),
];

export class SimulatedMapsProvider implements MapsProvider {
  readonly source = 'simulated';

  async searchPlaces({ query }: PlaceSearchRequest): Promise<Place[]> {
    const words = query
      .toLowerCase()
      .split(/\W+/)
      .filter((word) => word.length > 2);
    return PLACES.filter(({ tags }) => words.some((word) => tags.includes(word)))
      .slice(0, MAX_PLACE_RESULTS)
      .map(({ place }) => place);
  }
}
