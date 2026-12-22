import { MAX_ROAD_POINTS, type Coordinates, type Route } from '@wayfinder/shared';
import { afterEach, expect, it, vi } from 'vitest';
import { DriveSession, type GetRoute } from '../src/driving/drive-session';
import { DrivenTrail } from '../src/driving/driven-trail';
import { simulateDrive } from '../src/driving/position-sources';
import {
  distanceM,
  estimate,
  measureRoute,
  nextTurn,
  pathUntil,
  roadsAhead,
  START,
  updateProgress,
  type DriveStop,
} from '../src/driving/route-progress';

/** A flat test world measured in meters. Roads run straight, at 10 meters per second. */
const at = (east: number, north = 0): Coordinates => ({
  lat: 47.5 + north / 111_320,
  lng: -52.7 + east / (111_320 * Math.cos((47.5 * Math.PI) / 180)),
});
const gas: DriveStop = { number: 1, label: 'gas', placeId: 'gas', location: at(2000), visitS: 600 };
const mall: DriveStop = {
  number: 2,
  label: 'mall',
  placeId: 'mall',
  location: at(5000),
  visitS: 0,
};

function straightRoute(origin: Coordinates, stops: DriveStop[], slowdown = 1): Route {
  const path = [origin, ...stops.map((stop) => stop.location)];
  const legs = stops.map((_, i) => {
    const meters = Math.round(distanceM(path[i]!, path[i + 1]!));
    return { distanceM: meters, durationS: Math.round((meters / 10) * slowdown) };
  });
  return {
    path,
    legs,
    distanceM: legs.reduce((sum, leg) => sum + leg.distanceM, 0),
    durationS: legs.reduce((sum, leg) => sum + leg.durationS, 0),
    traffic: { delayS: 0, slowParts: [] },
  };
}

/** A route along these lines, with one leg for each. */
function routeAlong(roads: Coordinates[][]): Route {
  const legs = roads.map((road) => {
    const meters = road.slice(1).reduce((sum, to, i) => sum + distanceM(road[i]!, to), 0);
    return { distanceM: Math.round(meters), durationS: Math.round(meters / 10) };
  });
  return {
    path: [roads[0]![0]!, ...roads.flatMap((road) => road.slice(1))],
    legs,
    distanceM: legs.reduce((sum, leg) => sum + leg.distanceM, 0),
    durationS: legs.reduce((sum, leg) => sum + leg.durationS, 0),
    traffic: null,
  };
}
/** Around the north to the gas station, instead of straight there. */
const northRoad = routeAlong([
  [at(0), at(0, 1000), at(2000, 1000), gas.location],
  [gas.location, mall.location],
]);

/** A drive whose clock and route service are controlled by the test. */
async function startDrive({
  from = at(0),
  chosenRoute,
}: { from?: Coordinates; chosenRoute?: Route } = {}) {
  const stops = [gas, mall];
  let clock = 0;
  const getRoute = vi.fn<GetRoute>(async (origin, to, roads) =>
    roads ? routeAlong(roads) : straightRoute(origin, to),
  );
  const session = new DriveSession(stops, getRoute, { chosenRoute, now: () => clock });
  const move = async (location: Coordinates, { accuracyM = 5, afterS = 1 } = {}) => {
    clock += afterS * 1000;
    session.onFix({ location, accuracyM, at: clock });
    await Promise.resolve();
    await Promise.resolve();
    return session.getState();
  };
  /** Time passes, and the phone reports nothing, as a parked phone may. */
  const wait = async (seconds: number) => {
    clock += seconds * 1000;
    session.tick();
    await Promise.resolve();
    await Promise.resolve();
    return session.getState();
  };
  await move(from);
  expect(getRoute).toHaveBeenCalledTimes(1);
  return { session, getRoute, move, wait };
}

it('counts down as the driver moves, including the time planned at stops', async () => {
  const { move } = await startDrive();
  const { route, progress, fix } = await move(at(1000));
  const { toStopM, stopAt, arriveAt } = estimate(route!, progress, fix!.at);
  expect(toStopM).toBeCloseTo(1000, -1);
  expect((stopAt - fix!.at) / 1000).toBeCloseTo(100, 0);
  expect((arriveAt - fix!.at) / 1000).toBeCloseTo(100 + 600 + 300, 0);
});

it('keeps counting while the phone reports no new position', async () => {
  const { move, wait } = await startDrive();
  const before = await move(at(1000));
  const { stopAt, arriveAt } = estimate(before.route!, before.progress, before.time);
  const parked = await wait(120);
  expect(parked.time).toBe(before.time + 120_000);
  expect(estimate(parked.route!, parked.progress, parked.time)).toMatchObject({
    stopAt: stopAt + 120_000,
    arriveAt: arriveAt + 120_000,
  });
});

it('keeps the clock of a simulated drive, which runs faster than real time', () => {
  const session = new DriveSession([gas, mall], vi.fn(), { isSimulated: true, now: () => 9_000 });
  session.onFix({ location: at(0), accuracyM: 5, at: 1_000 });
  session.tick();
  expect(session.getState().time).toBe(1_000);
});

it('marks only the part of the route already driven', async () => {
  const { move } = await startDrive();
  const { route, progress } = await move(at(1000));
  const driven = pathUntil(route!, progress.alongM);
  expect(driven).toHaveLength(2);
  expect(driven[0]).toEqual(at(0));
  expect(distanceM(driven[1]!, at(1000))).toBeLessThan(5);
  expect(pathUntil(route!, route!.distancesM.at(-1)!)).toEqual(route!.path);
});

it('asks for no new route while the driver follows the current one', async () => {
  const { move, getRoute } = await startDrive();
  for (let east = 100; east <= 1900; east += 100) await move(at(east, 10));
  expect(getRoute).toHaveBeenCalledTimes(1);
});

it('plans again from the current position after a wrong turn, to the stops that are left', async () => {
  const { move, getRoute } = await startDrive();
  await move(at(1000), { afterS: 60 });
  await move(at(1000, 100));
  await move(at(1000, 200));
  expect(getRoute).toHaveBeenCalledTimes(1);

  const state = await move(at(1000, 300));
  expect(getRoute).toHaveBeenCalledTimes(2);
  // Going north, which is heading 0. Without it, the new route could start with a U-turn.
  expect(getRoute).toHaveBeenLastCalledWith(at(1000, 300), [gas, mall], undefined, 0);
  expect(state.change?.reason).toBe('left_route');
});

it('knows which way the driver goes only once they have clearly moved', async () => {
  const { session, move, getRoute } = await startDrive();
  const headingSent = async () => {
    session.changeStops([gas, mall]);
    await Promise.resolve();
    return getRoute.mock.lastCall![3];
  };
  // A parked phone wanders a little, more so with a vague position.
  await move(at(15));
  expect(await headingSent()).toBeUndefined();
  await move(at(-60), { accuracyM: 50 });
  expect(await headingSent()).toBeUndefined();

  await move(at(100));
  expect(await headingSent()).toBe(90);
  await move(at(60));
  expect(await headingSent()).toBe(270);
  // Waiting at a red light does not turn the car.
  await move(at(62), { afterS: 60 });
  expect(await headingSent()).toBe(270);
});

it('is not fooled by one stray reading or by a weak signal', async () => {
  const { move, getRoute } = await startDrive();
  await move(at(500), { afterS: 60 });
  await move(at(500, 400));
  expect((await move(at(520))).progress.offRouteFixes).toBe(0);

  for (let i = 0; i < 5; i++) await move(at(600, 900), { accuracyM: 1500 });
  const state = await move(at(600, 900), { accuracyM: 1500 });
  expect(state.isWeakSignal).toBe(true);
  expect(state.fix!.location).toEqual(at(520));
  expect(getRoute).toHaveBeenCalledTimes(1);
});

it('keeps the old route when no new one can be found, and waits before trying again', async () => {
  const { move, getRoute } = await startDrive();
  await move(at(1000), { afterS: 60 });
  getRoute.mockRejectedValueOnce(new Error('Routes are unavailable right now.'));
  for (const north of [100, 200, 300]) await move(at(1000, north));
  const failed = await move(at(1000, 350));
  expect(failed.routeError).toBe('Routes are unavailable right now.');
  expect(failed.route).toBeDefined();

  await move(at(1000, 400));
  expect(getRoute).toHaveBeenCalledTimes(2);
  expect((await move(at(1000, 500), { afterS: 10 })).routeError).toBeUndefined();
  expect(getRoute).toHaveBeenCalledTimes(3);
});

it('notices arriving at a stop, waits there, and goes on when the driver leaves', async () => {
  const { move, getRoute } = await startDrive();
  expect((await move(at(1980))).progress.phase).toBe('at_stop');
  // Parking and walking around is not a wrong turn.
  for (const north of [60, 120, 180, 60]) await move(at(2000, north), { afterS: 100 });
  expect(getRoute).toHaveBeenCalledTimes(1);

  const left = await move(at(2300), { afterS: 100 });
  expect(left.progress.phase).toBe('driving');
  expect(left.route!.stops[left.progress.legIndex]).toEqual(mall);
  const arrived = await move(at(4990));
  expect(arrived.progress.phase).toBe('arrived');
  // The arrival time stays the same while the car is parked.
  const parked = await move(at(4990), { afterS: 600 });
  expect(estimate(parked.route!, parked.progress, parked.fix!.at).arriveAt).toBe(arrived.fix!.at);
});

it('does not count a stop as reached while the road there is still long', async () => {
  // The road passes 30 meters from the pin, then goes around for another two kilometers.
  const origin = at(0);
  const stop = { ...mall, location: at(1000, 30) };
  const path = [origin, at(2000), at(2000, 30), at(1000, 30)];
  const route = { distanceM: 3030, durationS: 303, traffic: null, path };
  const legs = [{ distanceM: 3030, durationS: 303 }];
  const session = new DriveSession([stop], async () => ({ ...route, legs }), { now: () => 0 });
  session.onFix({ location: origin, accuracyM: 5, at: 0 });
  await Promise.resolve();
  await Promise.resolve();
  for (let east = 100; east <= 1000; east += 100) {
    session.onFix({ location: at(east), accuracyM: 5, at: east * 100 });
  }
  expect(session.getState().progress).toMatchObject({ phase: 'driving' });
});

const lengthOf = (path: Coordinates[]) =>
  path.slice(1).reduce((sum, point, i) => sum + distanceM(path[i]!, point), 0);

it('keeps the line driven on earlier routes, and off them after a wrong turn', () => {
  const first = measureRoute(at(0), [gas], straightRoute(at(0), [gas]));
  const trail = new DrivenTrail();
  trail.onRoute(first, 0);
  trail.onRoute(first, 500);
  // North instead of on to the east. The 2 m step is GPS noise.
  trail.offRoute(at(500, 100));
  trail.offRoute(at(500, 102));
  trail.offRoute(at(500, 200));
  // The new route starts where the car is.
  const second = measureRoute(at(500, 200), [gas], straightRoute(at(500, 200), [gas]));
  trail.onRoute(second, 0);
  trail.onRoute(second, 100);

  const path = trail.path();
  expect(path[0]).toEqual(at(0));
  expect(path).toContainEqual(at(500, 100));
  expect(path).not.toContainEqual(at(500, 102));
  expect(lengthOf(path)).toBeCloseTo(800, 0);
});

it('goes on where the car is after a stop, without drawing the way there twice', () => {
  const route = measureRoute(at(0), [gas, mall], straightRoute(at(0), [gas, mall]));
  const trail = new DrivenTrail();
  trail.onRoute(route, 0);
  trail.onRoute(route, 2000);
  trail.pause();
  trail.onRoute(route, 2000);
  trail.onRoute(route, 2500);
  expect(lengthOf(trail.path())).toBeCloseTo(2500, 0);
});

it('shows the next turn before the next stop, and none off the route', () => {
  // North for 1 km, east for 2 km, then south to the gas station.
  const route = measureRoute(at(0), [gas, mall], {
    ...northRoad,
    turns: [
      { at: 1, direction: 'right', text: 'Turn right onto North Rd' },
      { at: 2, direction: 'right', text: 'Turn right onto Gas Rd' },
    ],
  });
  const turnAt = (alongM: number, progress = {}) => {
    const turn = nextTurn(route, { ...START, alongM, ...progress });
    return turn && [turn.text, Math.round(turn.inM)];
  };

  expect(turnAt(400)).toEqual(['Turn right onto North Rd', 600]);
  // The position lags a little, so a turn just behind the car is still the next one.
  expect(turnAt(1005)).toEqual(['Turn right onto North Rd', 0]);
  expect(turnAt(1020)).toEqual(['Turn right onto Gas Rd', 1980]);
  // After the last turn comes the stop, which the drive already shows.
  expect(turnAt(3500)).toBeUndefined();
  expect(turnAt(400, { offRouteFixes: 1 })).toBeUndefined();
  expect(turnAt(400, { phase: 'at_stop' })).toBeUndefined();
});

it('knows the way back from the way there when both use the same road', () => {
  const stop = { ...mall, location: at(0, 500) };
  const path = [at(0), at(2000), at(0), at(0, 500)];
  const leg = { distanceM: 4500, durationS: 450 };
  const route = measureRoute(at(0), [stop], { ...leg, legs: [leg], path, traffic: null });
  const turnedAround = { ...START, alongM: 2050 };
  const fix = { location: at(1700), accuracyM: 5, at: 0 };
  expect(updateProgress(route, turnedAround, fix).alongM).toBeCloseTo(2300, 0);
});

it('checks travel times again while driving, and reports only large changes', async () => {
  const { move, getRoute } = await startDrive();
  getRoute.mockImplementationOnce(async (origin, to) => straightRoute(origin, to, 1.1));
  expect((await move(at(200), { afterS: 301 })).change).toBeUndefined();

  getRoute.mockImplementationOnce(async (origin, to) => straightRoute(origin, to, 3));
  const { change } = await move(at(400), { afterS: 301 });
  expect(change).toMatchObject({ reason: 'new_times' });
  expect(change!.laterByS).toBeGreaterThan(180);
});

it('counts new travel times from now, also when the phone has not moved', async () => {
  const { move, wait, getRoute } = await startDrive();
  const parked = await move(at(0));
  getRoute.mockImplementationOnce(async (origin, to) => straightRoute(origin, to, 3));
  const { route, progress, time, change } = await wait(600);
  expect(getRoute).toHaveBeenCalledTimes(2);
  expect(time).toBe(parked.fix!.at + 600_000);
  expect(change).toMatchObject({ arriveAt: estimate(route!, progress, time).arriveAt });
});

it('ignores a route that arrives after the driver reached the stop', async () => {
  const { move, getRoute, session } = await startDrive();
  await move(at(1900));
  let answer = (_: Route) => {};
  getRoute.mockReturnValueOnce(new Promise<Route>((resolve) => (answer = resolve)));
  await move(at(1910), { afterS: 301 });
  const { route } = await move(at(1990));
  answer(straightRoute(at(1910), [gas, mall]));
  await new Promise((resolve) => setTimeout(resolve));
  expect(session.getState().route).toBe(route);
  expect(session.getState().progress.phase).toBe('at_stop');
});

it('keeps to the roads the driver picked, also when it checks travel times again', async () => {
  const { move, getRoute, session } = await startDrive({ chosenRoute: northRoad });
  expect(session.getState().route!.path).toContainEqual(at(0, 1000));

  await move(at(0, 500));
  await move(at(200, 1000), { afterS: 301 });
  expect(getRoute).toHaveBeenCalledTimes(2);
  const [toGas, toMall] = getRoute.mock.lastCall![2]!;
  // Only what is left of them.
  expect(distanceM(toGas![0]!, at(200, 1000))).toBeLessThan(5);
  expect(toGas).toContainEqual(at(2000, 1000));
  expect(distanceM(toMall!.at(-1)!, mall.location)).toBeLessThan(5);
  expect(session.getState().route!.isChosen).toBe(true);
});

it('gives up the picked roads once the driver leaves them', async () => {
  const { move, getRoute, session } = await startDrive({ chosenRoute: northRoad });
  await move(at(0, 500), { afterS: 60 });
  for (const east of [100, 200, 300]) await move(at(east, 500));
  expect(getRoute).toHaveBeenLastCalledWith(at(300, 500), [gas, mall], undefined, 90);
  expect(session.getState().route!.isChosen).toBe(false);
  await move(at(310, 490), { afterS: 301 });
  expect(getRoute.mock.lastCall![2]).toBeUndefined();
});

it('takes the best route when the drive starts far from the picked one', async () => {
  const { getRoute } = await startDrive({ from: at(1000, -900), chosenRoute: northRoad });
  expect(getRoute.mock.lastCall![2]).toBeUndefined();
});

it('sends few points, even for long roads', () => {
  const winding = Array.from({ length: 3000 }, (_, i) => at(i, (i % 2) * 5));
  const route = measureRoute(winding[0]!, [mall], routeAlong([winding]));
  const [road] = roadsAhead(route, START);
  expect(road!.length).toBeLessThanOrEqual(MAX_ROAD_POINTS);
  expect(road![0]).toEqual(winding[0]);
  expect(distanceM(road!.at(-1)!, winding.at(-1)!)).toBeLessThan(5);
});

afterEach(() => void vi.useRealTimers());

it('replaces only the stops ahead when the trip is changed', async () => {
  const { move, session, getRoute } = await startDrive();
  expect((await move(at(1990))).progress.phase).toBe('at_stop');

  const pharmacy = { label: 'pharmacy', placeId: 'pharmacy', location: at(3000), visitS: 900 };
  const { number: _, ...end } = mall;
  session.changeStops([pharmacy, end]);
  await Promise.resolve();
  const state = await move(at(2000));
  expect(state.stops.map((stop) => `${stop.number} ${stop.label}`)).toEqual([
    '1 gas',
    '2 pharmacy',
    '3 mall',
  ]);
  expect(state.nextNumber).toBe(2);
  expect(getRoute.mock.lastCall![1].map((stop) => stop.label)).toEqual(['pharmacy', 'mall']);
});

it('notices a stop that was reached while the route was still being made', async () => {
  let answer = (_: Route) => {};
  const session = new DriveSession(
    [gas, mall],
    () => new Promise<Route>((resolve) => (answer = resolve)),
  );
  const start = at(0);
  session.onFix({ location: start, accuracyM: 5, at: 0 });
  // The car parks before the route arrives, and a parked phone reports nothing more.
  session.onFix({ location: gas.location, accuracyM: 5, at: 1000 });
  answer(straightRoute(start, [gas, mall]));
  await new Promise((resolve) => setTimeout(resolve));
  expect(session.getState().progress.phase).toBe('at_stop');
});

it('drops a route for the old stops that arrives after a change', async () => {
  const { move, getRoute, session } = await startDrive();
  let answer = (_: Route) => {};
  getRoute.mockReturnValueOnce(new Promise<Route>((resolve) => (answer = resolve)));
  await move(at(1000), { afterS: 301 });
  session.changeStops([{ ...mall }]);
  answer(straightRoute(at(1000), [gas, mall]));
  await new Promise((resolve) => setTimeout(resolve));
  expect(getRoute).toHaveBeenCalledTimes(3);
  expect(session.getState().route!.stops.map((stop) => stop.label)).toEqual(['mall']);
});

it('simulates a whole drive, with a wrong turn and a stop on the way', async () => {
  vi.useFakeTimers();
  const getRoute = vi.fn(async (origin: Coordinates, to: { location: Coordinates }[]) =>
    straightRoute(origin, to as DriveStop[]),
  );
  const session = new DriveSession([gas, mall], getRoute, { isSimulated: true });
  const startedAt = Date.now();
  const simulation = simulateDrive(session, at(0), getRoute);
  await vi.advanceTimersByTimeAsync(11_000);
  const planned = session.getState().route;
  simulation.takeWrongTurn();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(session.getState().change?.reason).toBe('left_route');
  expect(session.getState().route).not.toBe(planned);

  await vi.advanceTimersByTimeAsync(120_000);
  const { progress, fix } = session.getState();
  expect(progress.phase).toBe('arrived');
  // Its clock shows the time a real drive would take, including ten minutes for gas.
  expect((fix!.at - startedAt) / 1000).toBeGreaterThan(1100);
  expect((fix!.at - startedAt) / 1000).toBeLessThan(1400);
});
