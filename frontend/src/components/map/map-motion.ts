import type { Coordinates } from '@wayfinder/shared';
import { distanceM } from '../../driving/route-progress';

/** Plain calculations for moving things on the map. */

export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

export const mixPoints = (from: Coordinates, to: Coordinates, share: number): Coordinates => ({
  lat: mix(from.lat, to.lat, share),
  lng: mix(from.lng, to.lng, share),
});

/**
 * How much of a movement is done, from 0 to 1. A browser can draw a frame with a time from just
 * before the movement began, so that counts as 0.
 */
export const shareDone = (startedAt: number, durationMs: number, now: number) =>
  durationMs > 0 ? Math.min(1, Math.max(0, (now - startedAt) / durationMs)) : 1;

/** Fast at first, then slowing down into place. */
export const easeOut = (share: number) => 1 - (1 - share) ** 3;

/** Degrees clockwise from north. */
export function headingOf(from: Coordinates, to: Coordinates) {
  const east = (to.lng - from.lng) * Math.cos((from.lat * Math.PI) / 180);
  return (Math.atan2(east, to.lat - from.lat) * 180) / Math.PI;
}

/** How far to turn, the short way round: from 350 to 10 degrees is 20, not -340. */
export const turnBetween = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

const CIRCLE_POINTS = 48;

/** A circle on the ground, as a closed line. */
export function circleAround({ lat, lng }: Coordinates, radiusM: number): Coordinates[] {
  const latRadius = radiusM / distanceM({ lat, lng }, { lat: lat + 1, lng });
  const lngRadius = latRadius / Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: CIRCLE_POINTS + 1 }, (_, i) => {
    const angle = (i / CIRCLE_POINTS) * 2 * Math.PI;
    return { lat: lat + latRadius * Math.sin(angle), lng: lng + lngRadius * Math.cos(angle) };
  });
}

const SAMPLES = 40;
const sample = (path: Coordinates[]) => {
  const step = Math.ceil(path.length / SAMPLES);
  return path.filter((_, i) => i % step === 0);
};

/** Where a route is furthest from the others and from the pins, so a label there is clear. */
export function findLabelSpot(path: Coordinates[], others: Coordinates[][], pins: Coordinates[]) {
  const rest = [...pins, ...others.flatMap(sample)];
  let best = { spot: path[0]!, awayM: -1 };
  for (const spot of sample(path)) {
    const awayM = Math.min(...rest.map((point) => distanceM(spot, point)));
    if (awayM > best.awayM) best = { spot, awayM };
  }
  return best.spot;
}
