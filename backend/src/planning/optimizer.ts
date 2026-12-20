import type { RouteLeg } from '@wayfinder/shared';

/**
 * Chooses which place to use for each stop and in what order. Plain arithmetic with no
 * network or AI: it tries every combination, so the answer is the best one available.
 *
 * All times are seconds after departure.
 */

export type Strength = 'must' | 'prefer';

export type Candidate = {
  placeId: string;
  /** null means the provider does not say. */
  wheelchairAccessibleParking: boolean | null;
  /** Seconds after departure. null means unknown, undefined that hours do not apply. */
  openPeriods?: { fromS: number; untilS: number }[] | null;
};

export type PlannedStop = {
  /** Different for every stop, the destination included. */
  id: string;
  accessibleParking?: Strength;
};

export type Waypoint = PlannedStop & {
  /** "prefer" marks an optional stop, such as "coffee if there's time". */
  strength: Strength;
  visitS: number;
  /** Empty when the search found nothing. */
  candidates: Candidate[];
};

export type Problem = {
  waypoints: Waypoint[];
  /** Always the last stop. Already settled with the user, so there is only one candidate. */
  destination: PlannedStop & { candidate: Candidate };
  order: { before: string; after: string; strength: Strength }[];
  arriveWithin?: { seconds: number; strength: Strength };
  /** Extra driving compared with going straight to the destination. */
  maxDetour?: { seconds: number; strength: Strength };
};

export type Check = {
  constraint:
    | 'visit'
    | 'order'
    | 'arrive_by'
    | 'max_detour'
    | 'accessible_parking'
    | 'opening_hours';
  strength: Strength;
  status: 'met' | 'not_confirmed' | 'not_met';
  stopId?: string;
  /** How far over the limit, for arrive_by and max_detour. */
  overByS?: number;
};

export type Visit = { stopId: string; candidate: Candidate; visitS: number };

export type Plan = {
  stops: { stopId: string; placeId: string; arriveS: number; leaveS: number }[];
  drivingS: number;
  distanceM: number;
  arriveS: number;
  checks: Check[];
};

/** The second choice, kept to explain the first. Negative means it was quicker. */
export type RunnerUp = { plan: Plan; laterByS: number };

export type Optimized =
  | { outcome: 'planned'; plan: Plan; runnerUp: RunnerUp | null; optionsCompared: number }
  /** Every alternative breaks at least one "must", and its checks say which. */
  | { outcome: 'conflict'; alternatives: Plan[]; optionsCompared: number }
  | { outcome: 'unreachable' };

/** Travel between two places by ID. null means no road connects them. */
export type TravelTimes = (fromPlaceId: string, toPlaceId: string) => RouteLeg | null;

export const ORIGIN = 'origin';
const MAX_ALTERNATIVES = 3;

/** We accept up to this much extra travel to satisfy one preference. */
const PREFERENCE_WORTH_S = 10 * 60;
/** Unknown is better than a known "no", but worse than a known "yes". */
const CONFIRMATION_WORTH_S = PREFERENCE_WORTH_S / 2;

export function optimize(problem: Problem, travel: TravelTimes): Optimized {
  const ids = [...problem.waypoints, problem.destination].map((stop) => stop.id);
  // Otherwise one of the two would be lost, and still be reported as visited.
  if (new Set(ids).size < ids.length) throw new Error('Two stops have the same id.');

  const direct = travel(ORIGIN, problem.destination.candidate.placeId);
  if (!direct) return { outcome: 'unreachable' };

  const plans: Plan[] = [];
  for (const visits of listVisitOrders(problem.waypoints)) {
    const legs = listLegs(visits, problem, travel);
    if (legs) plans.push(evaluate(problem, visits, legs, direct.durationS));
  }
  plans.sort(comparePlans);

  const optionsCompared = plans.length;
  const [plan, second] = plans.filter((option) => brokenMusts(option).length === 0);
  if (plan) {
    const runnerUp = second ? { plan: second, laterByS: second.arriveS - plan.arriveS } : null;
    return { outcome: 'planned', plan, runnerUp, optionsCompared };
  }
  return { outcome: 'conflict', alternatives: listAlternatives(plans), optionsCompared };
}

/** Works out the timings of one plan and checks it against every constraint. */
export function evaluate(
  problem: Problem,
  visits: Visit[],
  legs: RouteLeg[],
  directDrivingS: number,
): Plan {
  const { destination } = problem;
  const route = [...visits, { stopId: destination.id, candidate: destination.candidate, visitS: 0 }];

  let clock = 0;
  const stops = route.map(({ stopId, candidate, visitS }, i) => {
    const arriveS = clock + legs[i]!.durationS;
    clock = arriveS + visitS;
    return { stopId, placeId: candidate.placeId, arriveS, leaveS: clock };
  });

  const drivingS = legs.reduce((sum, leg) => sum + leg.durationS, 0);
  return {
    stops,
    drivingS,
    distanceM: legs.reduce((sum, leg) => sum + leg.distanceM, 0),
    arriveS: clock,
    checks: runChecks(problem, route, stops, { arriveS: clock, detourS: drivingS - directDrivingS }),
  };
}

export const brokenMusts = (plan: Plan) =>
  plan.checks.filter((check) => check.strength === 'must' && check.status === 'not_met');

function runChecks(
  { waypoints, destination, order, arriveWithin, maxDetour }: Problem,
  route: Visit[],
  timings: Plan['stops'],
  { arriveS, detourS }: { arriveS: number; detourS: number },
): Check[] {
  const checks: Check[] = [];
  const position = new Map(route.map((visit, i) => [visit.stopId, i]));

  for (const { id, strength } of waypoints) {
    const status = position.has(id) ? 'met' : 'not_met';
    checks.push({ constraint: 'visit', strength, status, stopId: id });
  }

  for (const { before, after, strength } of order) {
    const first = position.get(before);
    const second = position.get(after);
    // Order means nothing once one of the two stops has been left out.
    if (first === undefined || second === undefined) continue;
    const status = first < second ? 'met' : 'not_met';
    checks.push({ constraint: 'order', strength, status, stopId: after });
  }

  for (const { id, accessibleParking } of [...waypoints, destination]) {
    const visit = route[position.get(id) ?? -1];
    if (!accessibleParking || !visit) continue;
    const available = visit.candidate.wheelchairAccessibleParking;
    const status = available === null ? 'not_confirmed' : available ? 'met' : 'not_met';
    checks.push({
      constraint: 'accessible_parking',
      strength: accessibleParking,
      status,
      stopId: id,
    });
  }

  route.forEach(({ stopId, candidate: { openPeriods } }, i) => {
    if (openPeriods === undefined) return;
    const { arriveS, leaveS } = timings[i]!;
    // Open for the whole visit, so nobody arrives two minutes before closing.
    const isOpen = openPeriods?.some((p) => p.fromS <= arriveS && leaveS <= p.untilS);
    const status = openPeriods === null ? 'not_confirmed' : isOpen ? 'met' : 'not_met';
    checks.push({ constraint: 'opening_hours', strength: 'must', status, stopId });
  });

  if (arriveWithin) checks.push(checkLimit('arrive_by', arriveS, arriveWithin));
  if (maxDetour) checks.push(checkLimit('max_detour', detourS, maxDetour));
  return checks;
}

function checkLimit(
  constraint: 'arrive_by' | 'max_detour',
  actualS: number,
  limit: { seconds: number; strength: Strength },
): Check {
  const overByS = Math.max(0, actualS - limit.seconds);
  const status = overByS === 0 ? 'met' : 'not_met';
  return { constraint, strength: limit.strength, status, overByS };
}

const skippedStops = (plan: Plan) =>
  plan.checks.filter((check) => check.constraint === 'visit' && check.status === 'not_met');

const skippedOptionalStops = (plan: Plan) =>
  skippedStops(plan).filter((check) => check.strength === 'prefer').length;

/** Total trip time, plus a penalty for every wish that is missed or unconfirmed. */
function cost(plan: Plan) {
  return plan.checks.reduce((total, { constraint, strength, status }) => {
    if (status === 'not_confirmed') return total + CONFIRMATION_WORTH_S;
    if (status === 'not_met' && strength === 'prefer' && constraint !== 'visit') {
      return total + PREFERENCE_WORTH_S;
    }
    return total;
  }, plan.arriveS);
}

/** Skipping always saves time, so optional stops are only skipped to protect a "must". */
const comparePlans = (a: Plan, b: Plan) =>
  skippedOptionalStops(a) - skippedOptionalStops(b) ||
  cost(a) - cost(b) ||
  a.distanceM - b.distanceM;

/**
 * The different ways out of a conflict, such as "arrive late" or "skip the coffee". Plans
 * that give up more than another plan needs to are left out.
 */
function listAlternatives(sortedPlans: Plan[]): Plan[] {
  const options = new Map<string, { plan: Plan; broken: string[] }>();
  for (const plan of sortedPlans) {
    const broken = brokenMusts(plan).map((check) => `${check.constraint}:${check.stopId ?? ''}`);
    const key = broken.join('|');
    if (!options.has(key)) options.set(key, { plan, broken });
  }

  const all = [...options.values()];
  return all
    .filter(
      ({ broken }) =>
        !all.some(
          (other) =>
            other.broken.length < broken.length &&
            other.broken.every((constraint) => broken.includes(constraint)),
        ),
    )
    // Offer to keep the whole trip before offering to leave a stop out.
    .sort((a, b) => skippedStops(a.plan).length - skippedStops(b.plan).length)
    .slice(0, MAX_ALTERNATIVES)
    .map(({ plan }) => plan);
}

/** Every choice of places, including leaving a stop out, in every order. */
function listVisitOrders(waypoints: Waypoint[]): Visit[][] {
  const choices = waypoints.reduce<Visit[][]>(
    (partial, { id, visitS, candidates }) =>
      partial.flatMap((visits) => [
        visits,
        ...candidates.map((candidate) => [...visits, { stopId: id, candidate, visitS }]),
      ]),
    [[]],
  );
  return choices.flatMap(permutations);
}

function permutations<T>(items: T[]): T[][] {
  if (items.length < 2) return [items];
  return items.flatMap((item, i) =>
    permutations(items.toSpliced(i, 1)).map((rest) => [item, ...rest]),
  );
}

function listLegs(visits: Visit[], { destination }: Problem, travel: TravelTimes) {
  const placeIds = [
    ORIGIN,
    ...visits.map((visit) => visit.candidate.placeId),
    destination.candidate.placeId,
  ];
  const legs: RouteLeg[] = [];
  for (let i = 1; i < placeIds.length; i++) {
    const leg = travel(placeIds[i - 1]!, placeIds[i]!);
    if (!leg) return null;
    legs.push(leg);
  }
  return legs;
}
