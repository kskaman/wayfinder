import { routeSchema, type Coordinates, type Route, type RouteLeg } from '@wayfinder/shared';

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

export function straightLineM(a: Coordinates, b: Coordinates) {
  const halfLat = Math.sin(toRadians(b.lat - a.lat) / 2);
  const halfLng = Math.sin(toRadians(b.lng - a.lng) / 2);
  const h =
    halfLat ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * halfLng ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

type RouteParts = Pick<Route, 'legs' | 'path' | 'trafficIncluded'> & { stopCount: number };

/** Adds up the legs and checks the result, so every provider's routes behave the same. */
export function toRoute({ legs, path, trafficIncluded, stopCount }: RouteParts): Route {
  if (legs.length !== stopCount) throw new Error('The route does not have one leg per stop');
  return routeSchema.parse({
    distanceM: legs.reduce((sum, leg) => sum + leg.distanceM, 0),
    durationS: legs.reduce((sum, leg) => sum + leg.durationS, 0),
    legs,
    path,
    trafficIncluded,
  });
}

type Cell = { from: number; to: number; value: RouteLeg | null };

/** Providers return cells in any order. A missing cell is an error, not "unreachable". */
export function toGrid(cells: Cell[], rows: number, columns: number): (RouteLeg | null)[][] {
  const found = new Map(cells.map((cell) => [`${cell.from}:${cell.to}`, cell.value]));
  return Array.from({ length: rows }, (_, from) =>
    Array.from({ length: columns }, (_, to) => {
      const value = found.get(`${from}:${to}`);
      if (value === undefined) throw new Error('The travel-time matrix is incomplete');
      return value;
    }),
  );
}
