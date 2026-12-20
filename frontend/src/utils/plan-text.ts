import {
  movesDeadlineLater,
  needsAcceptance,
  type Itinerary,
  type PlanCheck,
  type PlanProgress,
  type PlanResponse,
  type Route,
} from '@wayfinder/shared';
import { formatDuration, formatTime } from './format';

/**
 * All wording about a plan is written here from checked facts. Only the search words in the
 * progress line come from the AI, so they are quoted.
 */

const joinNames = (names: string[]) => new Intl.ListFormat('en').format(names);

export function describeProgress(progress: PlanProgress): string {
  switch (progress.step) {
    case 'understanding':
      return 'Understanding your request…';
    case 'looking_up':
      return `Looking up ${joinNames(progress.queries.map((query) => `“${query}”`))}…`;
    case 'choosing':
      return 'Choosing the places…';
    case 'comparing_routes':
      return 'Comparing routes and traffic…';
  }
}

type BrokenLimit = PlanCheck & { constraint: Exclude<PlanCheck['constraint'], 'visit'> };

function describeLimit({ constraint, stopLabel = '', overByS = 0 }: BrokenLimit): string {
  switch (constraint) {
    case 'order':
      return `Visits ${stopLabel} in a different order`;
    case 'arrive_by':
      return `Arrives ${formatDuration(overByS)} late`;
    case 'max_detour':
      return `Detour is ${formatDuration(overByS)} longer than you wanted`;
    case 'accessible_parking':
      return `No accessible parking at ${stopLabel}`;
    case 'opening_hours':
      return `${stopLabel} is listed as closed at that time`;
  }
}

/** What this plan does not give the user, needs before wishes. */
export function listBroken({ checks }: Itinerary) {
  const broken = checks
    .filter((check) => check.status === 'not_met')
    .sort((a, b) => Number(b.strength === 'must') - Number(a.strength === 'must'));
  const skipped = broken
    .filter((check) => check.constraint === 'visit')
    .map((check) => check.stopLabel ?? '');
  return [
    ...(skipped.length ? [`Leaves out ${joinNames(skipped)}`] : []),
    ...broken
      .filter((check): check is BrokenLimit => check.constraint !== 'visit')
      .map(describeLimit),
  ];
}

/** Things the maps provider has no data for, so the user can check them. */
export function listUnconfirmed({ checks }: Itinerary) {
  const stopsWith = (constraint: PlanCheck['constraint']) =>
    checks
      .filter((check) => check.constraint === constraint && check.status === 'not_confirmed')
      .map((check) => check.stopLabel ?? 'the trip');
  const parking = stopsWith('accessible_parking');
  const hours = stopsWith('opening_hours');
  return [
    ...(parking.length ? [`Accessible parking: ${joinNames(parking)}`] : []),
    ...(hours.length ? [`Opening hours: ${joinNames(hours)}`] : []),
  ];
}

/** What the user has to accept before this plan can be used, if anything. */
export function describeAcceptance({ checks }: Itinerary) {
  const stops = checks.filter(needsAcceptance).map((check) => check.stopLabel ?? '');
  if (stops.length === 0) return undefined;
  return `I understand that accessible parking is not confirmed at ${joinNames(stops)}.`;
}

/** What the driver has to accept when a change would let them arrive later, if anything. */
export function describeDeadlineChange(current: string | null, next: string | null) {
  if (!movesDeadlineLater(current, next)) return undefined;
  const from = formatTime(current!);
  return next === null
    ? `I understand that my ${from} arrival deadline is removed.`
    : `I understand that my arrival deadline moves from ${from} to ${formatTime(next)}.`;
}

export function describeTraffic(traffic: Route['traffic']) {
  if (!traffic) return 'Without traffic';
  const delay = traffic.delayS >= 60 ? `, ${formatDuration(traffic.delayS)} delay` : '';
  return `With current traffic${delay}${traffic.slowParts.length ? ' (slow parts in red)' : ''}`;
}

export function explainChoice(plan: Extract<PlanResponse, { outcome: 'planned' }>) {
  const { runnerUp, options, optionsCompared } = plan;
  if (!runnerUp) return null;
  const chosen = new Set(options[0].itinerary.stops.map((stop) => stop.place.placeId));
  const others = runnerUp.itinerary.stops
    .filter((stop) => !chosen.has(stop.place.placeId))
    .map((stop) => stop.place.name);
  const alternative = others.length ? `using ${joinNames(others)}` : 'another order or fewer stops';
  const comparison =
    runnerUp.laterByS >= 60
      ? `would arrive ${formatDuration(runnerUp.laterByS)} later`
      : runnerUp.laterByS > -60
        ? 'would arrive at about the same time'
        : 'would arrive sooner but meet fewer of your wishes';
  return `Best of ${optionsCompared} options. The next best, ${alternative}, ${comparison}.`;
}
