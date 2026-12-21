import type { Coordinates, Route } from '@wayfinder/shared';
import {
  distanceM,
  estimate,
  headingOf,
  joinRoute,
  leaveStop,
  measureRoute,
  OFF_ROUTE_FIXES,
  reachStop,
  roadsAhead,
  START,
  updateProgress,
  type DriveRoute,
  type DriveStop,
  type Fix,
  type Progress,
} from './route-progress';

export type LocationProblem = 'denied' | 'unavailable';

export type DriveState = {
  /** The whole trip, with the stops already visited. */
  stops: DriveStop[];
  /** The number of the stop the driver is at or on the way to. */
  nextNumber: number;
  fix?: Fix;
  /** What arrival times count from. Time goes on when a parked phone reports no new position. */
  time: number;
  route?: DriveRoute;
  progress: Progress;
  isWeakSignal: boolean;
  isFindingRoute: boolean;
  locationProblem?: LocationProblem;
  /** Why the last request for a route failed. The old route, if any, stays in use. */
  routeError?: string;
  /** The last change worth telling the driver about. */
  change?: { reason: 'left_route' | 'new_times'; arriveAt: number; laterByS: number };
};

/**
 * With `roads`, the route keeps to them instead of looking for the fastest ones. Otherwise it goes
 * on in the direction of `headingDeg`, instead of beginning with a U-turn.
 */
export type GetRoute = (
  origin: Coordinates,
  stops: DriveStop[],
  roads?: Coordinates[][],
  headingDeg?: number,
) => Promise<Route>;

type SessionOptions = {
  nextNumber?: number;
  /** A route past all stops that the driver picked before the drive. */
  chosenRoute?: Route;
  now?: () => number;
  /** A simulated drive has its own clock, which runs faster. Its positions carry the time. */
  isSimulated?: boolean;
};

/** Above this, the position is too vague to say whether the driver left the route. */
const WEAK_SIGNAL_M = 100;
/** Positions of a parked phone wander, so a direction needs a clear move. */
const CLEAR_MOVE_M = 20;
/** Limits cost, and keeps a failing service from being asked again and again. */
const REQUEST_GAP_MS = 10_000;
/** Traffic changes, so travel times are checked again while driving. */
const REFRESH_MS = 5 * 60_000;
/** Smaller changes are not worth a driver's attention. */
const WORTH_TELLING_S = 3 * 60;

/** Follows one drive: takes positions in, and asks for a new route only when one is needed. */
export class DriveSession {
  private state: DriveState;
  private readonly listeners = new Set<() => void>();
  private lastRequestAt = -Infinity;
  /** The way the driver is going. Not known until they have moved. */
  private headingDeg?: number;
  private headingFrom?: Coordinates;
  private readonly now: () => number;
  private readonly isSimulated: boolean;
  /** Only for the first request. After that, the current route says whether it was chosen. */
  private chosenRoute?: Route;

  constructor(
    stops: DriveStop[],
    private readonly getRoute: GetRoute,
    { nextNumber = 1, chosenRoute, now = Date.now, isSimulated = false }: SessionOptions = {},
  ) {
    this.now = now;
    this.isSimulated = isSimulated;
    this.chosenRoute = chosenRoute;
    this.state = {
      stops,
      nextNumber,
      time: now(),
      progress: START,
      isWeakSignal: false,
      isFindingRoute: false,
    };
  }

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  onFix(fix: Fix) {
    const isWeakSignal = fix.accuracyM > WEAK_SIGNAL_M;
    if (isWeakSignal && this.state.route) {
      this.update({ isWeakSignal });
    } else {
      const { route, progress } = this.state;
      this.updateHeading(fix);
      this.update({
        fix,
        isWeakSignal,
        locationProblem: undefined,
        progress: route ? updateProgress(route, progress, fix) : progress,
      });
    }
    this.findRouteIfNeeded();
  }

  onLocationProblem(locationProblem: LocationProblem) {
    this.update({ locationProblem });
  }

  /** For when the position is too vague to notice the arrival. */
  reachStop() {
    const { route, progress, fix } = this.state;
    if (!route || !fix || progress.phase !== 'driving') return;
    this.update({ progress: reachStop(route, progress, this.clock()) });
  }

  /** Called on a timer, because a parked phone may not report new positions. */
  tick() {
    if (!this.isSimulated) this.update({});
    this.findRouteIfNeeded();
  }

  leaveStop() {
    const { route, progress } = this.state;
    if (!route || progress.phase !== 'at_stop') return;
    this.update({ progress: leaveStop(route, progress) });
    this.findRouteIfNeeded();
  }

  /** The stops still to come. Where the driver is now is not one of them. */
  stopsLeft(): DriveStop[] {
    const { stops, nextNumber, progress } = this.state;
    return stops.filter(({ number }) =>
      progress.phase === 'driving' ? number >= nextNumber : number > nextNumber,
    );
  }

  visitedStops(): DriveStop[] {
    const left = this.stopsLeft();
    return this.state.stops.filter((stop) => !left.includes(stop));
  }

  /**
   * Replaces what is still to come, after the user accepted a change. `visitedCount` is how many
   * stops were visited when the change was planned. A stop reached since then is part of `next`,
   * so it must not be kept as well. Being there, the driver arrives at it again at once.
   */
  changeStops(next: Omit<DriveStop, 'number'>[], visitedCount = this.visitedStops().length) {
    const visited = this.state.stops.slice(0, visitedCount);
    const stops = [...visited, ...next].map((stop, i) => ({ ...stop, number: i + 1 }));
    this.lastRequestAt = -Infinity;
    this.update({
      stops,
      nextNumber: visited.length + 1,
      route: undefined,
      progress: START,
      change: undefined,
      routeError: undefined,
    });
    this.findRouteIfNeeded();
  }

  private findRouteIfNeeded() {
    const { fix, route, progress, isFindingRoute } = this.state;
    const waitedMs = this.now() - this.lastRequestAt;
    if (!fix || isFindingRoute || progress.phase !== 'driving' || waitedMs < REQUEST_GAP_MS) return;

    const hasLeftRoute = progress.offRouteFixes >= OFF_ROUTE_FIXES;
    if (!route || hasLeftRoute || waitedMs >= REFRESH_MS) {
      void this.findRoute(fix.location, hasLeftRoute ? 'left_route' : 'new_times');
    }
  }

  private async findRoute(origin: Coordinates, reason: 'left_route' | 'new_times') {
    const before = this.state;
    const stops = this.stopsLeft();
    this.lastRequestAt = this.now();
    this.update({ isFindingRoute: true });
    try {
      const roads = reason === 'new_times' ? this.chosenRoads(origin) : undefined;
      const found = await this.getRoute(origin, stops, roads, this.headingDeg);
      const route = { ...measureRoute(origin, stops, found), isChosen: roads !== undefined };
      const { progress, nextNumber } = this.state;
      // A stop was reached, or the trip was changed, while this route was being made.
      const isOutdated =
        nextNumber !== before.nextNumber ||
        this.state.stops !== before.stops ||
        progress.phase !== 'driving';
      this.update({
        isFindingRoute: false,
        routeError: undefined,
        ...(!isOutdated && this.useRoute(route, reason)),
      });
      if (isOutdated) this.findRouteIfNeeded();
    } catch (error) {
      this.update({
        isFindingRoute: false,
        routeError: error instanceof Error ? error.message : 'Routes are unavailable right now.',
      });
    }
  }

  /** The rest of the roads the driver picked. Leaving them once gives them up. */
  private chosenRoads(origin: Coordinates) {
    const { route, progress, stops, nextNumber } = this.state;
    if (route) return route.isChosen ? roadsAhead(route, progress) : undefined;
    if (!this.chosenRoute) return undefined;
    const chosen = measureRoute(origin, stops, this.chosenRoute);
    this.chosenRoute = undefined;
    const joined = joinRoute(chosen, nextNumber - 1, origin);
    return joined && roadsAhead(chosen, joined);
  }

  private useRoute(route: DriveRoute, reason: 'left_route' | 'new_times'): Partial<DriveState> {
    const { route: oldRoute, progress, fix, change } = this.state;
    // The driver may have moved since the route was asked for.
    const next = { route, progress: updateProgress(route, START, fix!) };
    if (!oldRoute) return next;

    const time = this.clock();
    const { arriveAt } = estimate(route, next.progress, time);
    const laterByS = (arriveAt - estimate(oldRoute, progress, time).arriveAt) / 1000;
    const isWorthTelling = reason === 'left_route' || Math.abs(laterByS) >= WORTH_TELLING_S;
    return { ...next, change: isWorthTelling ? { reason, arriveAt, laterByS } : change };
  }

  private updateHeading({ location, accuracyM }: Fix) {
    const from = (this.headingFrom ??= location);
    if (distanceM(from, location) < Math.max(CLEAR_MOVE_M, 2 * accuracyM)) return;
    this.headingDeg = (Math.round(headingOf(from, location)) + 360) % 360;
    this.headingFrom = location;
  }

  /** The last position's time, or later if the phone has reported none since. */
  private clock() {
    const at = this.state.fix?.at ?? this.now();
    return this.isSimulated ? at : Math.max(at, this.now());
  }

  private update(changes: Partial<DriveState>) {
    this.state = { ...this.state, ...changes };
    this.state.time = this.clock();
    const { route, progress } = this.state;
    if (route) this.state.nextNumber = route.stops[progress.legIndex]!.number;
    // What was said about the last stretch no longer matters once a stop is reached.
    if (changes.progress && changes.progress.phase !== 'driving') {
      this.state = { ...this.state, change: undefined, routeError: undefined };
    }
    for (const listener of this.listeners) listener();
  }
}
