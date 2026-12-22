import { MAX_ROAD_POINTS, type Coordinates, type Route, type Turn } from '@wayfinder/shared';

/**
 * Works out how far along the route the driver is. Plain calculations, all in the browser, so
 * following a trip does not send the driver's position anywhere.
 */

export type Fix = {
  location: Coordinates;
  accuracyM: number;
  /** Milliseconds. A simulated drive has its own clock. */
  at: number;
};

export type DriveStop = {
  /** Matches the number on the map and in the list. */
  number: number;
  label: string;
  placeId: string;
  location: Coordinates;
  visitS: number;
};

export type DriveRoute = {
  origin: Coordinates;
  /** The stops still to come when this route was made. One leg for each. */
  stops: DriveStop[];
  path: Coordinates[];
  /** For every point of the path, its distance from the start. */
  distancesM: number[];
  legs: { startM: number; endM: number; durationS: number }[];
  traffic: Route['traffic'];
  /** In travel order, each with its distance from the start. */
  turns: DriveTurn[];
  /** The driver picked these roads, so a faster route must not replace them. */
  isChosen?: boolean;
};

export type DriveTurn = Omit<Turn, 'at'> & { alongM: number };

export type Progress = {
  legIndex: number;
  alongM: number;
  phase: 'driving' | 'at_stop' | 'arrived';
  /** When the driver reached the stop they are at. */
  reachedAt?: number;
  /** One stray GPS reading is not a wrong turn, so several in a row are needed. */
  offRouteFixes: number;
};

export const OFF_ROUTE_FIXES = 3;
const OFF_ROUTE_M = 40;
/** Close enough to the end of the leg to count as arrived. */
const ARRIVED_ROAD_M = 40;
/** A place's pin is often away from the road, so being near the pin counts too... */
const ARRIVED_PIN_M = 60;
/** ...unless there is still some way to drive, as on the far side of a highway. */
const ARRIVED_PIN_ROAD_M = 300;
/** Wide enough to walk around a parking lot without "leaving" the stop. */
const LEFT_STOP_M = 250;
/** Further from the chosen roads than this, the trip did not start where it was planned. */
const JOIN_ROUTE_M = 250;
/** The provider moves the start onto a road, so a parked car can look off the route. */
const MOVED_M = 50;
/** Looking nearby first avoids jumping ahead where a route passes the same place twice. */
const SEARCH_BACK_M = 100;
const SEARCH_AHEAD_M = 500;

export const START: Progress = { legIndex: 0, alongM: 0, phase: 'driving', offRouteFixes: 0 };

const METERS_PER_DEGREE = 111_320;

/** Treats the earth as flat, which is accurate to well under 1% over a city. */
function offsetM(from: Coordinates, to: Coordinates) {
  return {
    x: (to.lng - from.lng) * METERS_PER_DEGREE * Math.cos((from.lat * Math.PI) / 180),
    y: (to.lat - from.lat) * METERS_PER_DEGREE,
  };
}

export function distanceM(from: Coordinates, to: Coordinates) {
  const { x, y } = offsetM(from, to);
  return Math.hypot(x, y);
}

/** Degrees clockwise from north. */
export function headingOf(from: Coordinates, to: Coordinates) {
  const { x, y } = offsetM(from, to);
  return (Math.atan2(x, y) * 180) / Math.PI;
}

/** The point `sideM` meters to the right of the way from one point to another. */
export function pointBeside(from: Coordinates, to: Coordinates, sideM: number): Coordinates {
  const { x, y } = offsetM(from, to);
  const scale = sideM / (Math.hypot(x, y) || 1) / METERS_PER_DEGREE;
  return {
    lat: from.lat - x * scale,
    lng: from.lng + (y * scale) / Math.cos((from.lat * Math.PI) / 180),
  };
}

export function measureRoute(origin: Coordinates, stops: DriveStop[], route: Route): DriveRoute {
  const distancesM = [0];
  for (let i = 1; i < route.path.length; i++) {
    distancesM.push(distancesM[i - 1]! + distanceM(route.path[i - 1]!, route.path[i]!));
  }
  // The drawn line is slightly shorter than the road, so leg lengths are scaled to fit it.
  const scale = route.distanceM ? distancesM.at(-1)! / route.distanceM : 0;
  let endM = 0;
  const legs = route.legs.map((leg) => {
    const startM = endM;
    endM += leg.distanceM * scale;
    return { startM, endM, durationS: leg.durationS };
  });
  return {
    origin,
    stops,
    path: route.path,
    distancesM,
    legs,
    traffic: route.traffic,
    turns: (route.turns ?? []).map(({ at, ...turn }) => ({ ...turn, alongM: distancesM[at]! })),
  };
}

/** A turn just behind the car still counts, because the position lags a little. */
const PASSED_TURN_M = 10;

/** The next turn before the next stop, and how far away it is. */
export function nextTurn(route: DriveRoute, { phase, legIndex, alongM, offRouteFixes }: Progress) {
  // Off the route, its turns are not the driver's turns.
  if (phase !== 'driving' || offRouteFixes > 0) return undefined;
  const { endM } = route.legs[legIndex]!;
  const turn = route.turns.find(
    (candidate) => candidate.alongM > alongM - PASSED_TURN_M && candidate.alongM < endM,
  );
  return turn && { ...turn, inM: Math.max(0, turn.alongM - alongM) };
}

function nearestOnPath(route: DriveRoute, location: Coordinates, fromM: number, toM: number) {
  const { path, distancesM } = route;
  let best = { alongM: fromM, awayM: Infinity };
  for (let i = 1; i < path.length; i++) {
    const startM = distancesM[i - 1]!;
    const endM = distancesM[i]!;
    if (endM < fromM || startM > toM) continue;

    const a = offsetM(location, path[i - 1]!);
    const b = offsetM(location, path[i]!);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    // The limits apply before measuring, so a point outside them never counts as close.
    const lengthM = endM - startM || 1;
    const minShare = Math.max(0, (fromM - startM) / lengthM);
    const maxShare = Math.min(1, (toM - startM) / lengthM);
    const wanted = lengthSquared ? -(a.x * dx + a.y * dy) / lengthSquared : 0;
    const share = clamp(wanted, minShare, maxShare);
    const awayM = Math.hypot(a.x + share * dx, a.y + share * dy);
    if (awayM < best.awayM) {
      best = { alongM: startM + share * (endM - startM), awayM };
    }
  }
  return best;
}

export function pointAt({ path, distancesM }: DriveRoute, alongM: number): Coordinates {
  const i = distancesM.findIndex((distance) => distance >= alongM);
  if (i === -1) return path.at(-1)!;
  if (i === 0) return path[0]!;
  const [from, to] = [path[i - 1]!, path[i]!];
  const [startM, endM] = [distancesM[i - 1]!, distancesM[i]!];
  const share = (alongM - startM) / (endM - startM);
  return {
    lat: from.lat + share * (to.lat - from.lat),
    lng: from.lng + share * (to.lng - from.lng),
  };
}

/** The route from its start up to a distance along it. */
export const pathUntil = (route: DriveRoute, alongM: number): Coordinates[] => [
  ...route.path.filter((_, i) => route.distancesM[i]! < alongM),
  pointAt(route, alongM),
];

/** The route between two distances along it. */
export const pathBetween = (route: DriveRoute, fromM: number, toM: number): Coordinates[] => [
  pointAt(route, fromM),
  ...route.path.filter((_, i) => route.distancesM[i]! > fromM && route.distancesM[i]! < toM),
  pointAt(route, toM),
];

/** Where on its way to the next stop the driver is, or nothing if that is far from these roads. */
export function joinRoute(
  route: DriveRoute,
  legIndex: number,
  location: Coordinates,
): Progress | undefined {
  const { startM, endM } = route.legs[legIndex]!;
  const { alongM, awayM } = nearestOnPath(route, location, startM, endM);
  return awayM <= JOIN_ROUTE_M ? { ...START, legIndex, alongM } : undefined;
}

/** The roads still to drive, one line for each stop, with few enough points to send. */
export function roadsAhead(route: DriveRoute, { legIndex, alongM }: Progress): Coordinates[][] {
  return route.legs.slice(legIndex).map(({ startM, endM }) => {
    const fromM = Math.max(startM, alongM);
    const between = route.path.filter((_, i) => {
      const distance = route.distancesM[i]!;
      return distance > fromM && distance < endM;
    });
    const step = Math.ceil(between.length / (MAX_ROAD_POINTS - 2)) || 1;
    const kept = between.filter((_, i) => i % step === 0);
    return [pointAt(route, fromM), ...kept, pointAt(route, endM)];
  });
}

export function reachStop(route: DriveRoute, progress: Progress, at: number): Progress {
  const isLast = progress.legIndex === route.legs.length - 1;
  return {
    legIndex: progress.legIndex,
    alongM: route.legs[progress.legIndex]!.endM,
    phase: isLast ? 'arrived' : 'at_stop',
    reachedAt: at,
    offRouteFixes: 0,
  };
}

export const leaveStop = (route: DriveRoute, { legIndex }: Progress): Progress => ({
  ...START,
  legIndex: legIndex + 1,
  alongM: route.legs[legIndex + 1]!.startM,
});

export function updateProgress(route: DriveRoute, progress: Progress, fix: Fix): Progress {
  const { legIndex, alongM, phase } = progress;
  const leg = route.legs[legIndex]!;
  const pinM = distanceM(fix.location, route.stops[legIndex]!.location);

  if (phase === 'arrived') return progress;
  if (phase === 'at_stop') {
    return pinM > LEFT_STOP_M ? updateProgress(route, leaveStop(route, progress), fix) : progress;
  }

  const toleranceM = OFF_ROUTE_M + fix.accuracyM;
  let nearest = nearestOnPath(
    route,
    fix.location,
    Math.max(leg.startM, alongM - SEARCH_BACK_M),
    Math.min(leg.endM, alongM + SEARCH_AHEAD_M),
  );
  if (nearest.awayM > toleranceM) {
    // Possibly further along, for example after a tunnel without GPS.
    nearest = nearestOnPath(route, fix.location, leg.startM, leg.endM);
  }
  const isOffRoute = nearest.awayM > toleranceM;
  const leftM = leg.endM - nearest.alongM;

  if (
    (!isOffRoute && leftM < ARRIVED_ROAD_M) ||
    (pinM < ARRIVED_PIN_M && leftM < ARRIVED_PIN_ROAD_M)
  ) {
    return reachStop(route, progress, fix.at);
  }
  if (!isOffRoute) return { ...progress, alongM: nearest.alongM, offRouteFixes: 0 };
  if (distanceM(fix.location, route.origin) < MOVED_M) return progress;
  return { ...progress, offRouteFixes: progress.offRouteFixes + 1 };
}

/** What is left to drive, and when the driver arrives, counting the planned time at stops. */
export function estimate(route: DriveRoute, progress: Progress, at: number) {
  const { legIndex, alongM, phase, reachedAt = at } = progress;
  if (phase === 'arrived') return { toStopM: 0, stopAt: reachedAt, arriveAt: reachedAt };
  const leg = route.legs[legIndex]!;
  const leftM = leg.endM - alongM;
  const legM = leg.endM - leg.startM;
  const toStopS = phase === 'driving' && legM > 0 ? leg.durationS * (leftM / legM) : 0;

  let toEndS = toStopS;
  for (let i = legIndex + 1; i < route.legs.length; i++) {
    const stayedS = phase === 'at_stop' && i === legIndex + 1 ? (at - reachedAt) / 1000 : 0;
    toEndS += Math.max(0, route.stops[i - 1]!.visitS - stayedS) + route.legs[i]!.durationS;
  }
  return { toStopM: leftM, stopAt: at + toStopS * 1000, arriveAt: at + toEndS * 1000 };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
