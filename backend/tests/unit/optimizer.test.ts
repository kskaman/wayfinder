import { describe, expect, it } from 'vitest';
import {
  optimize,
  ORIGIN,
  type Candidate,
  type Optimized,
  type Problem,
  type TravelTimes,
  type Waypoint,
} from '../../src/planning/optimizer.js';

const MINUTE = 60;

/**
 * Places on a straight road, one number per place: the minutes from the start. The mall is
 * at 20, so anything between 0 and 20 is on the way.
 */
const ROAD: Record<string, number> = {
  [ORIGIN]: 0,
  fuelA: 5,
  fuelB: 8,
  coffee: 10,
  pharmacy: 15,
  mall: 20,
  fuelFar: 40,
};
const travel: TravelTimes = (from, to) => {
  const minutes = Math.abs(ROAD[from]! - ROAD[to]!);
  return { durationS: minutes * MINUTE, distanceM: minutes * 1000 };
};

const place = (placeId: string, parking: boolean | null = null): Candidate => ({
  placeId,
  wheelchairAccessibleParking: parking,
});
const stop = (id: string, candidates: Candidate[], extra: Partial<Waypoint> = {}): Waypoint => ({
  id,
  strength: 'must',
  visitS: 10 * MINUTE,
  candidates,
  ...extra,
});
const problem = (waypoints: Waypoint[], extra: Partial<Problem> = {}): Problem => ({
  waypoints,
  destination: { id: 'end', candidate: place('mall') },
  order: [],
  ...extra,
});
const within = (minutes: number, strength: 'must' | 'prefer' = 'must') => ({
  seconds: minutes * MINUTE,
  strength,
});

const fuel = stop('fuel', [place('fuelA')]);
const coffee = stop('coffee', [place('coffee')]);
const pharmacy = stop('pharmacy', [place('pharmacy')]);

function planned(result: Optimized) {
  if (result.outcome !== 'planned') throw new Error(`Expected a plan, got ${result.outcome}`);
  return result.plan;
}
function alternatives(result: Optimized) {
  if (result.outcome !== 'conflict') throw new Error(`Expected a conflict, got ${result.outcome}`);
  return result.alternatives;
}
const placesOf = (plan: { stops: { placeId: string }[] }) => plan.stops.map((s) => s.placeId);
const check = (plan: ReturnType<typeof planned>, constraint: string) =>
  plan.checks.find((c) => c.constraint === constraint);

describe('choosing places and order', () => {
  it('finds the quickest order, whatever order the stops were asked for in', () => {
    const plan = planned(optimize(problem([pharmacy, fuel, coffee]), travel));
    expect(placesOf(plan)).toEqual(['fuelA', 'coffee', 'pharmacy', 'mall']);
  });

  it('adds driving and visit times exactly', () => {
    const plan = planned(optimize(problem([fuel]), travel));
    expect(plan.stops).toEqual([
      { stopId: 'fuel', placeId: 'fuelA', arriveS: 5 * MINUTE, leaveS: 15 * MINUTE },
      { stopId: 'end', placeId: 'mall', arriveS: 30 * MINUTE, leaveS: 30 * MINUTE },
    ]);
    expect(plan).toMatchObject({ drivingS: 20 * MINUTE, distanceM: 20_000 });
  });

  it('picks the place that costs the least time and says how much it saves', () => {
    const result = optimize(problem([stop('fuel', [place('fuelFar'), place('fuelB')])]), travel);
    expect(placesOf(planned(result))).toEqual(['fuelB', 'mall']);
    expect(result).toMatchObject({ runnerUp: { laterByS: 40 * MINUTE } });
  });

  it('drives straight there when there are no stops', () => {
    expect(placesOf(planned(optimize(problem([]), travel)))).toEqual(['mall']);
  });

  it('keeps a required order even when it is slower', () => {
    const order = [{ before: 'pharmacy', after: 'fuel', strength: 'must' as const }];
    const plan = planned(optimize(problem([fuel, pharmacy], { order }), travel));
    expect(placesOf(plan)).toEqual(['pharmacy', 'fuelA', 'mall']);
  });

  it('ignores a preferred order when it costs too much', () => {
    const order = [{ before: 'pharmacy', after: 'fuel', strength: 'prefer' as const }];
    const plan = planned(optimize(problem([fuel, pharmacy], { order }), travel));
    expect(placesOf(plan)).toEqual(['fuelA', 'pharmacy', 'mall']);
    expect(check(plan, 'order')?.status).toBe('not_met');
  });

  it('refuses two stops with the same id, because it could not tell them apart', () => {
    const sameIdAsTheMall = stop('end', [place('pharmacy')]);
    expect(() => optimize(problem([sameIdAsTheMall]), travel)).toThrow('same id');
    expect(() => optimize(problem([fuel, fuel]), travel)).toThrow('same id');
  });
});

describe('accessible parking', () => {
  const near = (parking: boolean | null) => place('fuelA', parking);
  const choose = (strength: 'must' | 'prefer', candidates: Candidate[]) =>
    planned(optimize(problem([stop('fuel', candidates, { accessibleParking: strength })]), travel));

  it('never picks a known "no" when it is a must', () => {
    expect(placesOf(choose('must', [near(false), place('fuelFar', true)]))[0]).toBe('fuelFar');
  });

  it('takes the quicker place when it is only preferred and too far away', () => {
    expect(placesOf(choose('prefer', [near(false), place('fuelFar', true)]))[0]).toBe('fuelA');
  });

  it('goes slightly out of the way for a confirmed place', () => {
    ROAD.fuelBehind = -2;
    expect(placesOf(choose('must', [near(null), place('fuelBehind', true)]))[0]).toBe('fuelBehind');
  });

  it('allows a place with no data, but marks it as not confirmed', () => {
    const plan = choose('must', [near(null)]);
    expect(check(plan, 'accessible_parking')?.status).toBe('not_confirmed');
  });
});

describe('opening hours', () => {
  const open = (fromMinute: number, untilMinute: number) => ({
    ...place('fuelA'),
    openPeriods: [{ fromS: fromMinute * MINUTE, untilS: untilMinute * MINUTE }],
  });
  const solve = (...candidates: Candidate[]) =>
    optimize(problem([stop('fuel', candidates)]), travel);

  // Fuel A is reached at minute 5 and left at minute 15.
  it('accepts a place that is open for the whole visit', () => {
    expect(check(planned(solve(open(5, 15))), 'opening_hours')?.status).toBe('met');
  });

  it.each([
    ['opens after we arrive', open(6, 60)],
    ['closes before we would leave', open(0, 14)],
    ['does not open at all', { ...place('fuelA'), openPeriods: [] }],
  ])('goes elsewhere when the place %s', (_reason, closed) => {
    const plan = planned(solve(closed, { ...place('fuelFar'), openPeriods: null }));
    expect(placesOf(plan)[0]).toBe('fuelFar');
    expect(check(plan, 'opening_hours')?.status).toBe('not_confirmed');
  });

  it('explains that the only place is closed', () => {
    const options = alternatives(solve(open(6, 60)));
    expect(check(options[0]!, 'opening_hours')).toMatchObject({ status: 'not_met' });
    expect(placesOf(options[1]!)).toEqual(['mall']);
  });
});

describe('limits', () => {
  it('skips an optional stop only when that saves the deadline', () => {
    const optional = { ...coffee, strength: 'prefer' as const };
    const plan = (minutes: number) =>
      placesOf(
        planned(optimize(problem([fuel, optional], { arriveWithin: within(minutes) }), travel)),
      );
    expect(plan(40)).toEqual(['fuelA', 'coffee', 'mall']);
    expect(plan(39)).toEqual(['fuelA', 'mall']);
  });

  it('reports a missed preferred deadline without refusing the trip', () => {
    const plan = planned(
      optimize(problem([fuel], { arriveWithin: within(25, 'prefer') }), travel),
    );
    expect(check(plan, 'arrive_by')).toMatchObject({ status: 'not_met', overByS: 5 * MINUTE });
  });

  it('counts only extra driving as a detour', () => {
    const far = stop('fuel', [place('fuelFar')]);
    const solve = (minutes: number) =>
      optimize(problem([far], { maxDetour: within(minutes) }), travel).outcome;
    expect(solve(40)).toBe('planned');
    expect(solve(39)).toBe('conflict');
  });
});

describe('when not everything fits', () => {
  it('offers to arrive late or to skip stops, and explains each', () => {
    // 20 minutes of driving and 30 of stops, with 40 allowed: one stop has to go.
    const options = alternatives(
      optimize(problem([fuel, pharmacy, coffee], { arriveWithin: within(40) }), travel),
    );
    expect(options).toHaveLength(3);
    expect(placesOf(options[0]!)).toEqual(['fuelA', 'coffee', 'pharmacy', 'mall']);
    expect(check(options[0]!, 'arrive_by')).toMatchObject({ overByS: 10 * MINUTE });
    for (const option of options.slice(1)) {
      expect(option.stops).toHaveLength(3);
      expect(check(option, 'arrive_by')?.status).toBe('met');
    }
  });

  it('never suggests giving up more than is needed', () => {
    const options = alternatives(
      optimize(problem([fuel, coffee], { arriveWithin: within(10) }), travel),
    );
    // Even driving straight there is too slow, so skipping stops would not help.
    expect(options.map(placesOf)).toEqual([['fuelA', 'coffee', 'mall']]);
  });

  it('offers to go without a stop when no place was found for it', () => {
    const options = alternatives(optimize(problem([fuel, stop('charger', [])]), travel));
    expect(options.map(placesOf)).toEqual([['fuelA', 'mall']]);
  });

  it('says so when the destination cannot be reached', () => {
    const noRoad: TravelTimes = (from, to) => (to === 'mall' ? null : travel(from, to));
    expect(optimize(problem([fuel]), noRoad)).toEqual({ outcome: 'unreachable' });
  });

  it('skips over a place that cannot be reached', () => {
    const noFuelA: TravelTimes = (from, to) => (to === 'fuelA' ? null : travel(from, to));
    const plan = planned(
      optimize(problem([stop('fuel', [place('fuelA'), place('fuelB')])]), noFuelA),
    );
    expect(placesOf(plan)).toEqual(['fuelB', 'mall']);
  });
});
