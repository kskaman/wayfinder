import type { Coordinates, Place, Route, RouteLeg } from '@wayfinder/shared';
import { MAX_TRAVEL_TIME_PAIRS } from '../config/constants.js';
import {
  brokenMusts,
  evaluate,
  optimize,
  ORIGIN,
  type Candidate,
  type Plan,
  type PlannedStop,
  type Problem,
  type RunnerUp,
  type Strength,
  type TravelTimes,
  type Waypoint,
} from '../planning/optimizer.js';
import { shortlist } from '../planning/shortlist.js';
import { logger } from '../utils/logger.js';
import { noRoute, type DirectionsService } from './directions.service.js';

export type PlanRequest = Pick<Problem, 'order' | 'maxDetour'> & {
  origin: Coordinates;
  departAt: Date;
  waypoints: (Omit<Waypoint, 'candidates'> & { candidates: Place[] })[];
  destination: PlannedStop & { place: Place };
  arriveBy?: { time: Date; strength: Strength };
};

/** A plan with its real route. Its times and checks include current traffic. */
export type RoutedPlan = { plan: Plan; route: Route };

export type PlanResult = { optionsCompared: number } &
  /** The same plan by different roads, best first. Each one keeps every "must". */
  (
    | { outcome: 'planned'; options: [RoutedPlan, ...RoutedPlan[]]; runnerUp: RunnerUp | null }
    /** Every option breaks at least one "must". */
    | { outcome: 'conflict'; options: RoutedPlan[] }
  );

/** The grid is (origin + places) by (places + destination), so one place adds a row and a column. */
const MAX_PLACES = Math.floor(Math.sqrt(MAX_TRAVEL_TIME_PAIRS)) - 1;
const MAX_ROUTE_ATTEMPTS = 2;

export class TripPlannerService {
  constructor(private readonly directions: DirectionsService) {}

  /**
   * Plans with estimated travel times, then checks the winner on its real route. Over very
   * long distances the estimates do not include current traffic. So if the route breaks a
   * "must", it plans once more with every time slowed down to match.
   */
  async plan(request: PlanRequest): Promise<PlanResult> {
    const { origin, destination } = request;
    const waypoints = shortlist(
      request.waypoints,
      origin,
      destination.place.location,
      request.departAt,
      MAX_PLACES,
    );
    const places = waypoints.flatMap((waypoint) => waypoint.candidates);
    const estimated = await this.getTravelTimes(origin, places, destination.place);
    const problem = toProblem({ ...request, waypoints });
    const locations = new Map(
      [...places, destination.place].map((place) => [place.placeId, place.location]),
    );

    const pointsOf = (plan: Plan) => [
      origin,
      ...plan.stops.map((stop) => locations.get(stop.placeId)!),
    ];
    const slowdownOf = (plan: Plan, route: Route) =>
      route.durationS / Math.max(1, estimatedDrivingS(plan, estimated));
    const onRoute = (plan: Plan, route: Route, slowdown = slowdownOf(plan, route)): RoutedPlan => ({
      plan: recheck(problem, plan, route.legs, slowDown(estimated, slowdown)),
      route,
    });

    let slowdown = 1;
    let optionsCompared = 0;
    let option: RoutedPlan | undefined;
    for (let attempt = 0; attempt < MAX_ROUTE_ATTEMPTS; attempt++) {
      const result = optimize(problem, slowDown(estimated, slowdown));
      if (result.outcome === 'unreachable') throw noRoute();
      optionsCompared = result.optionsCompared;

      if (result.outcome === 'conflict') {
        const options = await keepWhatWorks(
          result.alternatives.map(async (plan) =>
            onRoute(plan, await this.directions.computeRoute(pointsOf(plan))),
          ),
          option,
        );
        // On its real route, one of them may fit after all. Then it is a plan.
        const fitting = options.find(keepsMusts);
        return fitting
          ? { outcome: 'planned', options: [fitting], runnerUp: null, optionsCompared }
          : { outcome: 'conflict', options, optionsCompared };
      }
      const { plan, runnerUp } = result;
      const [best, ...others] = await this.directions.computeRoutes(pointsOf(plan));
      slowdown = slowdownOf(plan, best);
      option = onRoute(plan, best);
      if (keepsMusts(option)) {
        // Judged by the traffic on the best route, so that a longer way counts as a detour.
        const choices = others.map((route) => onRoute(plan, route, slowdown)).filter(keepsMusts);
        return { outcome: 'planned', options: [option, ...choices], runnerUp, optionsCompared };
      }
    }
    // Still over a limit, so show the last plan with its real times instead of hiding it.
    return { outcome: 'conflict', options: [option!], optionsCompared };
  }

  private async getTravelTimes(
    origin: Coordinates,
    places: Place[],
    destination: Place,
  ): Promise<TravelTimes> {
    const targets = [...places, destination];
    const grid = await this.directions.computeTravelTimes(
      [origin, ...places.map((place) => place.location)],
      targets.map((place) => place.location),
    );
    const rows = new Map([ORIGIN, ...places.map((place) => place.placeId)].map((id, i) => [id, i]));
    const columns = new Map(targets.map((place, i) => [place.placeId, i]));
    return (from, to) => grid[rows.get(from)!]![columns.get(to)!]!;
  }
}

/**
 * The compromises do not depend on each other, so one failed route must not cost the user the
 * others. If all of them fail, the route of an earlier attempt is still worth showing.
 */
async function keepWhatWorks(attempts: Promise<RoutedPlan>[], earlier?: RoutedPlan) {
  const results = await Promise.allSettled(attempts);
  const errors = results.filter((result) => result.status === 'rejected').map((r) => r.reason);
  for (const err of errors) logger.warn({ err }, 'Could not route one of the compromises');

  const routed = results.filter((result) => result.status === 'fulfilled').map((r) => r.value);
  if (routed.length > 0) return routed;
  if (earlier) return [earlier];
  throw errors[0];
}

const keepsMusts = ({ plan }: RoutedPlan) => brokenMusts(plan).length === 0;

function estimatedDrivingS(plan: Plan, estimated: TravelTimes) {
  const placeIds = [ORIGIN, ...plan.stops.map((stop) => stop.placeId)];
  return placeIds
    .slice(1)
    .reduce((total, placeId, i) => total + estimated(placeIds[i]!, placeId)!.durationS, 0);
}

const slowDown =
  (travel: TravelTimes, factor: number): TravelTimes =>
  (from, to) => {
    const leg = travel(from, to);
    return leg && { ...leg, durationS: Math.round(leg.durationS * factor) };
  };

function toProblem({ waypoints, destination, arriveBy, departAt, order, maxDetour }: PlanRequest) {
  const { place, ...stop } = destination;
  const secondsAfterStart = (iso: string) => (Date.parse(iso) - departAt.getTime()) / 1000;
  const toCandidate = ({ kind, openPeriods, ...rest }: Place): Candidate => ({
    ...rest,
    openPeriods:
      kind === 'address'
        ? undefined
        : openPeriods &&
          openPeriods.map(({ opens, closes }) => ({
            fromS: secondsAfterStart(opens),
            untilS: secondsAfterStart(closes),
          })),
  });

  const problem: Problem = {
    waypoints: waypoints.map((waypoint) => ({
      ...waypoint,
      candidates: waypoint.candidates.map(toCandidate),
    })),
    destination: { ...stop, candidate: toCandidate(place) },
    order,
    maxDetour,
  };
  if (arriveBy) {
    const seconds = Math.floor((arriveBy.time.getTime() - departAt.getTime()) / 1000);
    problem.arriveWithin = { seconds, strength: arriveBy.strength };
  }
  return problem;
}

/** The same stops in the same order, with the travel times of a real route. */
function recheck(problem: Problem, plan: Plan, legs: RouteLeg[], travel: TravelTimes): Plan {
  const visits = plan.stops.slice(0, -1).map(({ stopId, placeId }) => {
    const { candidates, visitS } = problem.waypoints.find((waypoint) => waypoint.id === stopId)!;
    return {
      stopId,
      visitS,
      candidate: candidates.find((candidate) => candidate.placeId === placeId)!,
    };
  });
  const direct = travel(ORIGIN, problem.destination.candidate.placeId) as RouteLeg;
  return evaluate(problem, visits, legs, direct.durationS);
}
