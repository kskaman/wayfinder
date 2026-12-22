import type {
  Coordinates,
  Place,
  PlaceSearchRequest,
  Route,
  Turn,
  TurnDirection,
} from '@wayfinder/shared';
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
function simulateLeg(...line: Coordinates[]) {
  const lineM = line.slice(1).reduce((sum, to, i) => sum + straightLineM(line[i]!, to), 0);
  const distanceM = Math.round(lineM * ROAD_DETOUR_FACTOR);
  if (distanceM > MAX_LEG_M) return null;
  return { distanceM, durationS: Math.round(distanceM / SPEED_M_PER_S) };
}

const straightRoads = (points: Coordinates[]) =>
  points.slice(1).map((point, i) => [points[i]!, point]);

/** Degrees clockwise from north, treating the earth as flat over a city. */
const headingOf = (from: Coordinates, to: Coordinates) =>
  (Math.atan2((to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180), to.lat - from.lat) *
    180) /
  Math.PI;

/** Positive turns right. */
function turnDirection(before: number, after: number): TurnDirection | null {
  const angle = ((after - before + 540) % 360) - 180;
  const side = angle > 0 ? 'right' : 'left';
  const size = Math.abs(angle);
  if (size < 20) return null;
  if (size < 45) return `slight_${side}`;
  if (size < 135) return side;
  if (size < 170) return `sharp_${side}`;
  return 'u_turn';
}

const TURN_TEXT: Record<TurnDirection, string> = {
  left: 'Turn left',
  right: 'Turn right',
  slight_left: 'Bear left',
  slight_right: 'Bear right',
  sharp_left: 'Turn sharp left',
  sharp_right: 'Turn sharp right',
  u_turn: 'Make a U-turn',
  straight: 'Go straight on',
  roundabout: 'Take the roundabout',
};

/** Every bend in a made-up road is a turn. Where one road meets the next is a stop, not a turn. */
function findTurns(roads: Coordinates[][]): Turn[] {
  const turns: Turn[] = [];
  let start = 0;
  for (const road of roads) {
    for (let i = 1; i < road.length - 1; i++) {
      const direction = turnDirection(
        headingOf(road[i - 1]!, road[i]!),
        headingOf(road[i]!, road[i + 1]!),
      );
      if (direction) turns.push({ at: start + i, direction, text: TURN_TEXT[direction] });
    }
    start += road.length - 1;
  }
  return turns;
}

/** Another way to the first stop, through a point beside the straight line. */
function bendFirst(points: Coordinates[]) {
  const [[from, to], ...rest] = straightRoads(points) as [Coordinates[], ...Coordinates[][]];
  const beside = {
    lat: (from!.lat + to!.lat) / 2 + (to!.lng - from!.lng) * 0.2,
    lng: (from!.lng + to!.lng) / 2 - (to!.lat - from!.lat) * 0.2,
  };
  return [[from!, beside, to!], ...rest];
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

  async computeRoute(points: Coordinates[], roads = straightRoads(points)): Promise<Route | null> {
    const legs = roads.map((road) => simulateLeg(...road));
    if (!legs.every((leg) => leg !== null)) return null;
    return toRoute({
      legs,
      path: [roads[0]![0]!, ...roads.flatMap((road) => road.slice(1))],
      traffic: null,
      turns: findTurns(roads),
      stopCount: points.length - 1,
    });
  }

  async computeRoutes(points: Coordinates[]): Promise<Route[]> {
    const routes = [
      await this.computeRoute(points),
      await this.computeRoute(points, bendFirst(points)),
    ];
    return routes.filter((route) => route !== null);
  }

  async computeTravelTimes(from: Coordinates[], to: Coordinates[]) {
    return from.map((a) => to.map((b) => simulateLeg(a, b)));
  }

  async findAddress(): Promise<string | null> {
    return 'Simulated address';
  }
}
