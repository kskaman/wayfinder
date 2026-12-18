import { routeSchema, type Route, type RouteLeg } from '@wayfinder/shared';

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
