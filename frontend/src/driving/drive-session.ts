import type { Coordinates, Route } from '@wayfinder/shared';
import {
  estimate,
  leaveStop,
  measureRoute,
  OFF_ROUTE_FIXES,
  reachStop,
  START,
  updateProgress,
  type DriveRoute,
  type DriveStop,
  type Fix,
  type Progress,
} from './route-progress';

export type LocationProblem = 'denied' | 'unavailable';

export type DriveState = {
  fix?: Fix;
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

export type GetRoute = (origin: Coordinates, stops: DriveStop[]) => Promise<Route>;

/** Above this, the position is too vague to say whether the driver left the route. */
const WEAK_SIGNAL_M = 100;
/** Limits cost, and keeps a failing service from being asked again and again. */
const REQUEST_GAP_MS = 10_000;
/** Traffic changes, so travel times are checked again while driving. */
const REFRESH_MS = 5 * 60_000;
/** Smaller changes are not worth a driver's attention. */
const WORTH_TELLING_S = 3 * 60;

/** Follows one drive: takes positions in, and asks for a new route only when one is needed. */
export class DriveSession {
  private state: DriveState = { progress: START, isWeakSignal: false, isFindingRoute: false };
  private readonly listeners = new Set<() => void>();
  private lastRequestAt = -Infinity;

  constructor(
    private readonly stops: DriveStop[],
    private readonly getRoute: GetRoute,
    private readonly now: () => number = Date.now,
  ) {}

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
    this.update({ progress: reachStop(route, progress, fix.at) });
  }

  leaveStop() {
    const { route, progress } = this.state;
    if (!route || progress.phase !== 'at_stop') return;
    this.update({ progress: leaveStop(route, progress) });
    this.findRouteIfNeeded();
  }

  /** Also called on a timer, because a parked phone may not report new positions. */
  findRouteIfNeeded() {
    const { fix, route, progress, isFindingRoute } = this.state;
    const waitedMs = this.now() - this.lastRequestAt;
    if (!fix || isFindingRoute || progress.phase !== 'driving' || waitedMs < REQUEST_GAP_MS) return;

    const hasLeftRoute = progress.offRouteFixes >= OFF_ROUTE_FIXES;
    if (!route || hasLeftRoute || waitedMs >= REFRESH_MS) {
      void this.findRoute(fix.location, hasLeftRoute ? 'left_route' : 'new_times');
    }
  }

  private async findRoute(origin: Coordinates, reason: 'left_route' | 'new_times') {
    const { progress: before } = this.state;
    const stops = this.state.route?.stops.slice(before.legIndex) ?? this.stops;
    this.lastRequestAt = this.now();
    this.update({ isFindingRoute: true });
    try {
      const route = measureRoute(origin, stops, await this.getRoute(origin, stops));
      const { progress } = this.state;
      // If a stop was reached in the meantime, this route still leads to it.
      const isOutdated = progress.legIndex !== before.legIndex || progress.phase !== 'driving';
      this.update({
        isFindingRoute: false,
        routeError: undefined,
        ...(!isOutdated && this.useRoute(route, reason)),
      });
    } catch (error) {
      this.update({
        isFindingRoute: false,
        routeError: error instanceof Error ? error.message : 'Routes are unavailable right now.',
      });
    }
  }

  private useRoute(route: DriveRoute, reason: 'left_route' | 'new_times'): Partial<DriveState> {
    const { route: oldRoute, progress, fix, change } = this.state;
    const next = { route, progress: START };
    if (!oldRoute) return next;

    const { arriveAt } = estimate(route, START, fix!.at);
    const laterByS = (arriveAt - estimate(oldRoute, progress, fix!.at).arriveAt) / 1000;
    const isWorthTelling = reason === 'left_route' || Math.abs(laterByS) >= WORTH_TELLING_S;
    return { ...next, change: isWorthTelling ? { reason, arriveAt, laterByS } : change };
  }

  private update(changes: Partial<DriveState>) {
    this.state = { ...this.state, ...changes };
    // What was said about the last stretch no longer matters once a stop is reached.
    if (changes.progress && changes.progress.phase !== 'driving') {
      this.state = { ...this.state, change: undefined, routeError: undefined };
    }
    for (const listener of this.listeners) listener();
  }
}
