import type { Coordinates, Place } from '@wayfinder/shared';
import { straightLineM } from '../utils/geo.js';
import type { Strength } from './optimizer.js';

type Stop = { accessibleParking?: Strength; candidates: Place[] };

/**
 * Picks the most promising places before paying for real travel times. Straight-line
 * distance is only used to choose what to look up, never shown or used in a plan.
 * Every stop gets one place before any stop gets a second.
 */
export function shortlist<T extends Stop>(
  stops: T[],
  origin: Coordinates,
  destination: Coordinates,
  limit: number,
): T[] {
  const detourM = ({ location }: Place) =>
    straightLineM(origin, location) + straightLineM(location, destination);

  const ranked = stops.map(({ accessibleParking, candidates }) => {
    const isRuledOut = (place: Place) =>
      Number(accessibleParking === 'must' && place.wheelchairAccessibleParking === false);
    return candidates.toSorted(
      (a, b) => isRuledOut(a) - isRuledOut(b) || detourM(a) - detourM(b),
    );
  });

  const kept = stops.map((): Place[] => []);
  const rounds = Math.max(0, ...ranked.map((places) => places.length));
  let remaining = limit;
  for (let round = 0; round < rounds; round++) {
    ranked.forEach((places, i) => {
      const place = places[round];
      if (!place || remaining === 0) return;
      kept[i]!.push(place);
      remaining--;
    });
  }
  return stops.map((stop, i) => ({ ...stop, candidates: kept[i]! }));
}
