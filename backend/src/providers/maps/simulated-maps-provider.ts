import type { Coordinates, Place, PlaceSearchRequest, Route } from '@wayfinder/shared';
import { MAX_PLACE_RESULTS } from '../../config/constants.js';
import { straightLineM } from '../../utils/geo.js';
import type { MapsProvider } from './maps-provider.js';
import { toRoute } from './route-utils.js';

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
    kind: 'business',
    openPeriods: null,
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

const ROAD_DETOUR_FACTOR = 1.3;
const SPEED_M_PER_S = 11;
const MAX_LEG_M = 1_000_000;

/** A made-up but predictable estimate, so tests always get the same numbers. */
function simulateLeg(from: Coordinates, to: Coordinates) {
  const distanceM = Math.round(straightLineM(from, to) * ROAD_DETOUR_FACTOR);
  if (distanceM > MAX_LEG_M) return null;
  return { distanceM, durationS: Math.round(distanceM / SPEED_M_PER_S) };
}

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

  async computeRoute(points: Coordinates[]): Promise<Route | null> {
    const legs = points.slice(1).map((point, i) => simulateLeg(points[i]!, point));
    if (!legs.every((leg) => leg !== null)) return null;
    return toRoute({
      legs,
      path: points,
      trafficIncluded: false,
      stopCount: points.length - 1,
    });
  }

  async computeTravelTimes(from: Coordinates[], to: Coordinates[]) {
    return from.map((a) => to.map((b) => simulateLeg(a, b)));
  }
}
