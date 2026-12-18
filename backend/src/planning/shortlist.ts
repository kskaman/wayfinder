import type { Coordinates, OpenPeriod, Place } from '@wayfinder/shared';
import { straightLineM } from '../utils/geo.js';
import type { Strength } from './optimizer.js';

const isWithin = (time: Date, { opens, closes }: OpenPeriod) =>
  Date.parse(opens) <= time.getTime() && time.getTime() < Date.parse(closes);

type Stop = { accessibleParking?: Strength; candidates: Place[] };

/**
 * Picks the most promising places before paying for real travel times. Straight-line
 * distance is only used to choose what to look up, never shown or used in a plan.
 * Places that look unusable go last, but stay in case there is nothing else.
 * Every stop gets one place before any stop gets a second.
 */
export function shortlist<T extends Stop>(
  stops: T[],
  origin: Coordinates,
  destination: Coordinates,
  departAt: Date,
  limit: number,
): T[] {
  const detourM = ({ location }: Place) =>
    straightLineM(origin, location) + straightLineM(location, destination);

  const ranked = stops.map(({ accessibleParking, candidates }) => {
    const isUnlikely = ({ wheelchairAccessibleParking, openPeriods }: Place) =>
      Number(accessibleParking === 'must' && wheelchairAccessibleParking === false) +
      Number(openPeriods?.every((p) => !isWithin(departAt, p)) ?? false);
    return candidates.toSorted(
      (a, b) => isUnlikely(a) - isUnlikely(b) || detourM(a) - detourM(b),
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
