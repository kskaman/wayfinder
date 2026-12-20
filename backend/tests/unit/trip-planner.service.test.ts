import type { Coordinates, Place, RouteLeg } from '@wayfinder/shared';
import { expect, it, vi } from 'vitest';
import { MAX_TRAVEL_TIME_PAIRS } from '../../src/config/constants.js';
import { SimulatedMapsProvider } from '../../src/providers/maps/simulated-maps-provider.js';
import { DirectionsService } from '../../src/services/directions.service.js';
import { TripPlannerService, type PlanRequest } from '../../src/services/trip-planner.service.js';

const departAt = new Date('2026-12-18T20:00:00Z');
const minutesLater = (minutes: number) => new Date(departAt.getTime() + minutes * 60_000);

const place = (placeId: string, lng: number, parking: boolean | null = null): Place => ({
  placeId,
  name: placeId,
  address: '',
  location: { lat: 47.56, lng },
  kind: 'business',
  openPeriods: null,
  wheelchairAccessibleParking: parking,
});

const request = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  origin: { lat: 47.56, lng: -52.7 },
  departAt,
  waypoints: [{ id: 'fuel', strength: 'must', visitS: 600, candidates: [place('fuel', -52.75)] }],
  destination: { id: 'end', place: place('mall', -52.8) },
  order: [],
  ...extra,
});

/** Simulated maps whose real routes take this many times as long as it estimated. */
class LiveTrafficMaps extends SimulatedMapsProvider {
  constructor(private readonly factor: number) {
    super();
  }
  override async computeRoute(points: Coordinates[], roads?: Coordinates[][]) {
    const route = (await super.computeRoute(points, roads))!;
    const adjust = (leg: RouteLeg) => ({ ...leg, durationS: leg.durationS * this.factor });
    return { ...route, ...adjust(route), legs: route.legs.map(adjust) };
  }
}

/** The same, but the requests that `fails` picks get no answer. */
function unreliableMaps(fails: (points: Coordinates[]) => boolean, factor = 1) {
  const maps = new LiveTrafficMaps(factor);
  const computeRoute = maps.computeRoute.bind(maps);
  maps.computeRoute = async (points, roads) => {
    if (fails(points)) throw new Error('timeout');
    return computeRoute(points, roads);
  };
  return maps;
}

const plan = (maps: SimulatedMapsProvider, body: PlanRequest) =>
  new TripPlannerService(new DirectionsService(maps)).plan(body);

it('returns a real route for the chosen plan', async () => {
  const result = await plan(new SimulatedMapsProvider(), request());
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops.map((stop) => stop.placeId)).toEqual(['fuel', 'mall']);
  expect(result.options[0].plan.drivingS).toBe(result.options[0].route.durationS);
  expect(result.options[0].plan.arriveS).toBe(result.options[0].route.durationS + 600);
});

it('offers other roads past the same stops, each with its own times', async () => {
  const result = await plan(new SimulatedMapsProvider(), request());
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  const [best, other] = result.options;
  expect(other!.plan.stops.map((stop) => stop.placeId)).toEqual(['fuel', 'mall']);
  expect(other!.route.path).not.toEqual(best.route.path);
  expect(other!.plan.arriveS).toBe(other!.route.durationS + 600);
  expect(other!.plan.arriveS).toBeGreaterThan(best.plan.arriveS);
});

it('leaves out other roads that would break a limit', async () => {
  const roadsWithin = async (extra: Partial<PlanRequest>) => {
    const result = await plan(new SimulatedMapsProvider(), request(extra));
    if (result.outcome !== 'planned') throw new Error('Expected a plan');
    return result.options.length;
  };
  // The best route takes about 25 minutes with the stop, and the other one half a minute more.
  expect(await roadsWithin({ arriveBy: { time: minutesLater(30), strength: 'must' } })).toBe(2);
  expect(await roadsWithin({ arriveBy: { time: minutesLater(25), strength: 'must' } })).toBe(1);
  expect(await roadsWithin({ maxDetour: { seconds: 5, strength: 'must' } })).toBe(1);
});

it('notices when live traffic breaks a deadline that typical times would meet', async () => {
  // About 15 minutes of typical driving plus a 10 minute stop.
  const body = request({ arriveBy: { time: minutesLater(30), strength: 'must' } });
  expect((await plan(new SimulatedMapsProvider(), body)).outcome).toBe('planned');

  const result = await plan(new LiveTrafficMaps(2), body);
  if (result.outcome !== 'conflict') throw new Error('Expected a conflict');
  expect(result.options[0]!.plan.arriveS).toBeGreaterThan(30 * 60);
});

it('notices when light traffic meets a deadline that typical times would miss', async () => {
  // Almost 25 minutes at typical times, and less than 23 on the real route.
  const body = request({ arriveBy: { time: minutesLater(24), strength: 'must' } });
  expect((await plan(new SimulatedMapsProvider(), body)).outcome).toBe('conflict');

  const result = await plan(new LiveTrafficMaps(0.85), body);
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops.map((stop) => stop.placeId)).toEqual(['fuel', 'mall']);
  expect(result.options[0].plan.arriveS).toBeLessThan(24 * 60);
});

it('drops an optional stop when live traffic makes the deadline tight', async () => {
  const body = request({ arriveBy: { time: minutesLater(32), strength: 'must' } });
  body.waypoints[0]!.strength = 'prefer';
  const result = await plan(new LiveTrafficMaps(2), body);
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops.map((stop) => stop.placeId)).toEqual(['mall']);
  expect(result.options[0].route.legs).toHaveLength(1);
});

it('gives every compromise a real route with live traffic', async () => {
  const result = await plan(
    new LiveTrafficMaps(1.2),
    request({ arriveBy: { time: minutesLater(20), strength: 'must' } }),
  );
  if (result.outcome !== 'conflict') throw new Error('Expected a conflict');
  expect(result.options).toHaveLength(2);
  for (const { plan: option, route } of result.options) {
    expect(route.legs).toHaveLength(option.stops.length);
    expect(option.drivingS).toBe(route.durationS);
  }
});

it('keeps the compromises that work when the route of another one fails', async () => {
  // There are two: arrive late, or leave out the fuel stop.
  const body = request({ arriveBy: { time: minutesLater(20), strength: 'must' } });
  const stopsOffered = async (fails: (points: Coordinates[]) => boolean) => {
    const result = await plan(unreliableMaps(fails), body);
    if (result.outcome !== 'conflict') throw new Error('Expected a conflict');
    return result.options.map((option) => option.plan.stops.map((stop) => stop.placeId));
  };
  expect(await stopsOffered(() => false)).toEqual([['fuel', 'mall'], ['mall']]);
  expect(await stopsOffered((points) => points.length === 2)).toEqual([['fuel', 'mall']]);
  expect(await stopsOffered((points) => points.length === 3)).toEqual([['mall']]);
  await expect(stopsOffered(() => true)).rejects.toMatchObject({ code: 'MAPS_UNAVAILABLE' });
});

it('still finds the compromise that fits after all when the route of another one fails', async () => {
  // As above: the deadline is only met on the real route, with the fuel stop.
  const body = request({ arriveBy: { time: minutesLater(24), strength: 'must' } });
  const result = await plan(
    unreliableMaps((points) => points.length === 2, 0.85),
    body,
  );
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops.map((stop) => stop.placeId)).toEqual(['fuel', 'mall']);
  expect(result.options[0].plan.arriveS).toBeLessThan(24 * 60);
});

it('offers the first route with its real times when no compromise gets a route', async () => {
  let requests = 0;
  // The first two requests are the roads of the first plan, which turns out to be late.
  const maps = unreliableMaps(() => ++requests > 2, 2);
  const result = await plan(
    maps,
    request({ arriveBy: { time: minutesLater(30), strength: 'must' } }),
  );
  if (result.outcome !== 'conflict') throw new Error('Expected a conflict');
  expect(requests).toBeGreaterThan(2);
  expect(result.options).toHaveLength(1);
  expect(result.options[0]!.plan.arriveS).toBe(result.options[0]!.route.durationS + 600);
  expect(result.options[0]!.plan.arriveS).toBeGreaterThan(30 * 60);
});

it('stays inside the travel-time budget and keeps a place for every stop', async () => {
  const maps = new SimulatedMapsProvider();
  const travelTimes = vi.spyOn(maps, 'computeTravelTimes');
  const waypoints = ['a', 'b', 'c'].map((id) => ({
    id,
    strength: 'must' as const,
    visitS: 60,
    candidates: [1, 2, 3, 4, 5].map((n) => place(`${id}${n}`, -52.7 - n / 100)),
  }));

  const result = await plan(maps, request({ waypoints }));
  const [from, to] = travelTimes.mock.calls[0]!;
  expect(from.length * to.length).toBeLessThanOrEqual(MAX_TRAVEL_TIME_PAIRS);
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops).toHaveLength(4);
});

it('does not waste the shortlist on places that cannot be used', async () => {
  const candidates = [1, 2, 3, 4].map((n) => place(`no${n}`, -52.75, false));
  const fuel = {
    id: 'fuel',
    strength: 'must' as const,
    visitS: 60,
    accessibleParking: 'must' as const,
    candidates: [...candidates, place('yes', -52.6, true)],
  };
  const result = await plan(new SimulatedMapsProvider(), request({ waypoints: [fuel] }));
  if (result.outcome !== 'planned') throw new Error('Expected a plan');
  expect(result.options[0].plan.stops[0]!.placeId).toBe('yes');
});

it('turns opening hours into times on this trip', async () => {
  const body = request();
  const [fuel] = body.waypoints[0]!.candidates;
  const statusWhenOpenFrom = async (minutes: number) => {
    fuel!.openPeriods = [
      {
        opens: minutesLater(minutes).toISOString(),
        closes: minutesLater(120).toISOString(),
      },
    ];
    const result = await plan(new SimulatedMapsProvider(), body);
    const { checks } =
      result.outcome === 'planned' ? result.options[0].plan : result.options[0]!.plan;
    return checks.find((c) => c.constraint === 'opening_hours' && c.stopId === 'fuel')?.status;
  };
  expect(await statusWhenOpenFrom(0)).toBe('met');
  expect(await statusWhenOpenFrom(60)).toBe('not_met');
});

it('reports an impossible destination and an outage as different errors', async () => {
  const overseas = request({ destination: { id: 'end', place: place('london', -0.12) } });
  await expect(plan(new SimulatedMapsProvider(), overseas)).rejects.toMatchObject({
    code: 'NO_ROUTE',
  });

  const down = new SimulatedMapsProvider();
  down.computeTravelTimes = async () => Promise.reject(new Error('timeout'));
  await expect(plan(down, request())).rejects.toMatchObject({ code: 'MAPS_UNAVAILABLE' });
});
