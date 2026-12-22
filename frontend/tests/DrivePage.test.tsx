import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PlanCheck, PlanResponse, TripDetail, TripStatus } from '@wayfinder/shared';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DrivePage } from '../src/pages/DrivePage';
import { formatTime } from '../src/utils/format';

const tripId = '00000000-0000-4000-8000-000000000001';
const start = { lat: 47.56, lng: -52.71 };
const mall = { lat: 47.56, lng: -52.75 };
const createdAt = '2026-12-18T20:00:00.000Z';

const tripWith = (status: TripStatus, location: TripDetail['stops'][number]['location']) => {
  const stop = { placeId: 'place', placeSource: 'simulated' as const, visitS: 0, done: false };
  return {
    id: tripId,
    status,
    arriveBy: null,
    createdAt,
    stops: [
      { ...stop, position: 0, kind: 'origin', label: 'Start', location: null },
      { ...stop, position: 1, kind: 'destination', label: 'mall', location },
    ],
  } satisfies TripDetail;
};

const pharmacy = { lat: 47.56, lng: -52.73 };
const planStop = (label: string, location: typeof mall, minutes: number) => ({
  label,
  place: {
    placeId: label,
    name: `Test ${label}`,
    address: '',
    location,
    kind: 'business' as const,
    openPeriods: null,
    wheelchairAccessibleParking: null,
  },
  arriveAt: createdAt,
  leaveAt: new Date(Date.parse(createdAt) + minutes * 60_000).toISOString(),
  visitAssumed: false,
});
const leg = { distanceM: 1500, durationS: 150 };
const accepted = { conversationId: tripId, planId: '00000000-0000-4000-8000-000000000002' };
const planWith = (
  checks: PlanCheck[],
  planId = accepted.planId,
  arriveBy: string | null = null,
): PlanResponse => ({
  conversationId: accepted.conversationId,
  source: 'simulated',
  outcome: 'planned',
  startPlace: null,
  departAt: createdAt,
  arriveBy,
  optionsCompared: 1,
  cannotVerify: [],
  runnerUp: null,
  options: [
    {
      planId,
      itinerary: {
        stops: [planStop('pharmacy', pharmacy, 15), planStop('mall', mall, 0)],
        drivingS: 300,
        distanceM: 3000,
        checks,
      },
      route: {
        distanceM: 3000,
        durationS: 300,
        legs: [leg, leg],
        path: [start, pharmacy, mall],
        traffic: null,
      },
    },
  ],
});

let trip: TripDetail;
let changedPlan: PlanResponse;
let changeFails = false;
let progressFails = false;
/** While set, saving a change waits for it. */
let changeIsSaving: Promise<void> | undefined;
let durationS: number;
/** While set, routes bend at the pharmacy, which is a turn before the mall. */
let turnsAtPharmacy: boolean;
let sent: { method: string; path: string; body?: unknown }[];
let device: { onFix: PositionCallback; onError: PositionErrorCallback } | undefined;

// jsdom has no modal dialogs yet. Nor does it make the page behind one inert.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};

beforeEach(() => {
  trip = tripWith('confirmed', mall);
  changedPlan = planWith([]);
  durationS = 300;
  turnsAtPharmacy = false;
  sent = [];
  device = undefined;
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { method = 'GET', body } = init ?? {};
    const path = url.replace('/api/v1', '');
    if (method !== 'GET') sent.push({ method, path, body: body && JSON.parse(String(body)) });
    if (path === '/directions') {
      const leg = { distanceM: 3003, durationS };
      const { stops } = JSON.parse(String(body)) as { stops: (typeof mall)[] };
      const route = {
        distanceM: leg.distanceM * stops.length,
        durationS: durationS * stops.length,
        legs: stops.map(() => leg),
        path: turnsAtPharmacy ? [start, pharmacy, ...stops] : [start, ...stops],
        traffic: null,
        ...(turnsAtPharmacy && {
          turns: [{ at: 1, direction: 'left', text: 'Turn left onto Queen St' }],
        }),
      };
      return Response.json({ source: 'simulated', route });
    }
    if (path === '/plans') {
      return new Response(`${JSON.stringify({ type: 'done', response: changedPlan })}\n`);
    }
    const isProgress = path.endsWith('/progress');
    if (isProgress && progressFails) {
      const message = 'Something went wrong.';
      return Response.json(
        { error: { code: 'INTERNAL_ERROR', message }, requestId: 'test' },
        { status: 500 },
      );
    }
    if (method === 'PUT' && !isProgress) await changeIsSaving;
    if (method === 'PUT' && !isProgress && changeFails) {
      const message = 'That plan is out of date. Please plan the trip again.';
      return Response.json(
        { error: { code: 'NOT_FOUND', message }, requestId: 'test' },
        { status: 404 },
      );
    }
    if (method === 'PATCH') {
      trip = { ...trip, ...JSON.parse(String(body)) };
      // Like the API, which forgets the places of a trip that has ended.
      if (trip.status !== 'active') {
        trip.stops = trip.stops.map((stop) => ({ ...stop, placeId: null, location: null }));
      }
    }
    return Response.json(trip);
  });
  vi.stubGlobal('navigator', {
    ...navigator,
    geolocation: {
      watchPosition: (onFix: PositionCallback, onError: PositionErrorCallback) => {
        device = { onFix, onError };
        return 1;
      },
      clearWatch: () => {},
    },
  });
});
afterEach(() => {
  changeFails = false;
  progressFails = false;
  changeIsSaving = undefined;
  cleanup();
  vi.unstubAllGlobals();
});

const open = (state?: unknown) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: `/trips/${tripId}/drive`, state }]}>
        <Routes>
          <Route path="/trips/:tripId/drive" element={<DrivePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }));

const moveTo = ({ lat, lng }: { lat: number; lng: number }) =>
  act(async () =>
    device!.onFix({
      coords: { latitude: lat, longitude: lng, accuracy: 5 },
      timestamp: Date.now(),
    } as GeolocationPosition),
  );

const statusChanges = () => sent.filter(({ method }) => method === 'PATCH').map(({ body }) => body);

it('drives a saved trip and completes it on arrival', async () => {
  open();
  expect(await screen.findByText('Finding your position…')).toBeTruthy();
  expect(statusChanges()).toEqual([{ status: 'active' }]);

  await moveTo(start);
  expect(await screen.findByText('Next stop')).toBeTruthy();
  expect(screen.getByText('3.0 km')).toBeTruthy();

  await moveTo(mall);
  expect(await screen.findByText('You have arrived')).toBeTruthy();
  expect(statusChanges()).toEqual([{ status: 'active' }, { status: 'completed' }]);
  // The trip is loaded again, now without its places. The result has to stay on screen.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.getByText('You have arrived')).toBeTruthy();
  // The position went to the route service once, and nowhere else.
  expect(sent.filter(({ body }) => JSON.stringify(body).includes('"lat"'))).toHaveLength(1);
});

it('shows the next turn, and alerts once when it is close', async () => {
  turnsAtPharmacy = true;
  const vibrate = vi.fn(() => true);
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
  try {
    open();
    await screen.findByText('Finding your position…');
    await moveTo(start);
    expect(await screen.findByText('Turn left onto Queen St')).toBeTruthy();
    expect(screen.getByText('In 1.5 km')).toBeTruthy();
    expect(vibrate).not.toHaveBeenCalled();

    // About 300 m before the turn, then a little closer.
    await moveTo({ lat: 47.56, lng: -52.726 });
    expect(await screen.findByText('In 300 m')).toBeTruthy();
    expect(screen.getByText('Coming up: Turn left onto Queen St')).toBeTruthy();
    await moveTo({ lat: 47.56, lng: -52.728 });
    expect(await screen.findByText('In 150 m')).toBeTruthy();
    expect(vibrate).toHaveBeenCalledTimes(1);

    // Past the turn, the mall is next, and it needs no turn.
    await moveTo({ lat: 47.56, lng: -52.733 });
    await waitFor(() => expect(screen.queryByText('Turn left onto Queen St')).toBeNull());
  } finally {
    Reflect.deleteProperty(navigator, 'vibrate');
  }
});

it('counts from now when the last position the phone reported is old', async () => {
  // Five minutes to the mall, so arriving within two is three minutes late.
  trip.arriveBy = new Date(Date.now() + 2 * 60_000).toISOString();
  open();
  await screen.findByText('Finding your position…');
  // A parked phone may report nothing new for a long time.
  const tenMinutesAgo = Date.now() - 10 * 60_000;
  const coords = { latitude: start.lat, longitude: start.lng, accuracy: 5 };
  await act(async () =>
    device!.onFix({ coords, timestamp: tenMinutesAgo } as GeolocationPosition),
  );
  expect(await screen.findByText(/^3 min late for/)).toBeTruthy();
});

it('explains what to do when location is refused', async () => {
  open();
  await screen.findByText('Finding your position…');
  act(() => device!.onError({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError));
  expect(await screen.findByText(/Allow location for this site/)).toBeTruthy();

  await press('Try again');
  await moveTo(start);
  expect(await screen.findByText('Next stop')).toBeTruthy();
  expect(screen.queryByText(/Allow location for this site/)).toBeNull();
});

it('labels a simulated drive, and leaves the saved trip and the device location alone', async () => {
  open({ start: { title: 'Your location', location: start } });
  await press('Simulate this drive');
  expect(await screen.findByText('Simulated drive')).toBeTruthy();
  expect(await screen.findByText('Next stop')).toBeTruthy();
  const before = device;
  await press('Stop simulation');
  // Back on the road with the real position, and nothing was marked as done.
  expect(await screen.findByText('Finding your position…')).toBeTruthy();
  expect(device).not.toBe(before);
  expect(sent.some(({ method }) => method === 'PUT')).toBe(false);
});

it('does not complete the saved trip when a simulated drive arrives', async () => {
  durationS = 5;
  open({ start: { title: 'Your location', location: start } });
  await press('Simulate this drive');
  expect(await screen.findByText('You have arrived', {}, { timeout: 4000 })).toBeTruthy();
  expect(statusChanges()).toEqual([{ status: 'active' }]);
});

/** Puts a stop before the mall, at the pharmacy's position. */
function addStop(label: string, done = false) {
  const [origin, end] = trip.stops;
  const stop = { ...end!, label, placeId: label, location: pharmacy, done };
  trip.stops = [origin!, { ...stop, kind: 'waypoint' }, { ...end!, position: 2 }];
}
async function startDriving() {
  open();
  await screen.findByText('Finding your position…');
  await moveTo(start);
}

const addPharmacy = async () => {
  await press('Change trip');
  await userEvent.type(screen.getByLabelText('What should change?'), 'Add a pharmacy{Enter}');
  await screen.findByRole('button', { name: 'Use this trip' });
};
const bodiesTo = (path: string) => sent.filter((r) => r.path === path).map((r) => r.body);

it('changes the trip on the road only after the driver accepts it', async () => {
  open();
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await addPharmacy();
  expect(bodiesTo('/plans')).toEqual([
    expect.objectContaining({
      start,
      message: 'Add a pharmacy',
      drive: { tripId, visitedPlaceIds: [] },
    }),
  ]);
  expect(sent.some(({ method }) => method === 'PUT')).toBe(false);

  await press('Use this trip');
  expect(await screen.findByText('Pharmacy', { exact: false, selector: 'p' })).toBeTruthy();
  expect(bodiesTo(`/trips/${tripId}/plan`)).toEqual([accepted]);
  expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    '1pharmacy',
    '2mall',
  ]);
});

it('changes nothing until the driver accepts that parking they need is not confirmed', async () => {
  const parking = { constraint: 'accessible_parking', status: 'not_confirmed' } as const;
  const checks: PlanCheck[] = [{ ...parking, strength: 'must', stopLabel: 'pharmacy' }];
  const box = () =>
    screen.getByRole<HTMLInputElement>('checkbox', { name: /not confirmed at pharmacy/ });
  const isBlocked = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: 'Use this trip' }).disabled;
  changedPlan = planWith(checks);
  await startDriving();
  await addPharmacy();
  expect(isBlocked()).toBe(true);
  await userEvent.click(box());
  expect(isBlocked()).toBe(false);

  // The next answer can mean another pharmacy, so it has to be accepted again.
  const planId = '00000000-0000-4000-8000-000000000003';
  changedPlan = planWith(checks, planId);
  await userEvent.type(screen.getByLabelText('What should change?'), 'Another one{Enter}');
  await waitFor(() => expect(box().checked).toBe(false));
  expect(isBlocked()).toBe(true);

  await userEvent.click(box());
  await press('Use this trip');
  expect(bodiesTo(`/trips/${tripId}/plan`)).toEqual([
    { ...accepted, planId, acceptsUnconfirmed: true },
  ]);
});

it('changes nothing until the driver accepts a later deadline, or none', async () => {
  const deadline = '2026-12-18T21:00:00.000Z';
  const box = () => screen.queryByRole<HTMLInputElement>('checkbox', { name: /deadline/ });
  const isBlocked = () =>
    screen.getByRole<HTMLButtonElement>('button', { name: 'Use this trip' }).disabled;
  const answer = async (arriveBy: string | null, planId: string) => {
    changedPlan = planWith([], planId, arriveBy);
    const asked = bodiesTo('/plans').length;
    await userEvent.type(screen.getByLabelText('What should change?'), 'Again{Enter}');
    await waitFor(() => expect(bodiesTo('/plans')).toHaveLength(asked + 1));
  };
  trip.arriveBy = deadline;
  changedPlan = planWith([], accepted.planId, '2026-12-18T20:50:00.000Z');
  await startDriving();
  await addPharmacy();
  // Arriving earlier is never a problem.
  expect(box()).toBeNull();
  expect(isBlocked()).toBe(false);

  const later = '2026-12-18T21:20:00.000Z';
  await answer(later, '00000000-0000-4000-8000-000000000003');
  const moves = `my arrival deadline moves from ${formatTime(deadline)} to ${formatTime(later)}`;
  expect(await screen.findByRole('checkbox', { name: new RegExp(moves) })).toBeTruthy();
  expect(isBlocked()).toBe(true);
  await userEvent.click(box()!);
  expect(isBlocked()).toBe(false);

  const planId = '00000000-0000-4000-8000-000000000004';
  await answer(null, planId);
  const removed = `my ${formatTime(deadline)} arrival deadline is removed`;
  expect(await screen.findByRole('checkbox', { name: new RegExp(removed) })).toBeTruthy();
  expect(box()!.checked).toBe(false);
  await userEvent.click(box()!);
  await press('Use this trip');
  expect(bodiesTo(`/trips/${tripId}/plan`)).toEqual([
    { ...accepted, planId, acceptsNewDeadline: true },
  ]);
});

it('keeps a change in a simulated drive out of the saved trip, and builds on it', async () => {
  open({ start: { title: 'Your location', location: start } });
  await press('Simulate this drive');
  await addPharmacy();
  expect(screen.getByText(/Paused while you change the trip/)).toBeTruthy();
  await press('Use this trip');
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
  expect(sent.some(({ method }) => method === 'PUT')).toBe(false);
  expect(statusChanges()).toEqual([{ status: 'active' }]);

  await addPharmacy();
  expect(bodiesTo('/plans')[1]).toMatchObject({ drive: { basedOn: accepted } });
});

it('says which stops were already visited when the trip is changed', async () => {
  addStop('gas');
  await startDriving();
  await press('I am at this stop');
  await press('Not yet');
  await addPharmacy();
  expect(bodiesTo('/plans')).toMatchObject([{ drive: { visitedPlaceIds: ['gas'] } }]);

  await press('Use this trip');
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3));
});

/** Drives towards the pharmacy, with a change on screen that still includes the pharmacy. */
async function planChangeBeforePharmacy() {
  addStop('pharmacy');
  await startDriving();
  await addPharmacy();
}
const listedStops = () => screen.getAllByRole('listitem').map((item) => item.textContent);

it('drops a planned change once the driver reaches a stop that is in it', async () => {
  await planChangeBeforePharmacy();
  await moveTo(pharmacy);
  expect(await screen.findByText('You are at')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Use this trip' })).toBeNull();
  expect(screen.getByText(/You reached a stop before the change was made/)).toBeTruthy();
  expect(listedStops()).toEqual(['1pharmacy', '2mall']);

  // The next change starts from here.
  await press('Not yet');
  await addPharmacy();
  expect(bodiesTo('/plans')[1]).toMatchObject({ drive: { visitedPlaceIds: ['pharmacy'] } });
});

it('lists a stop once when it is reached while the change is being saved', async () => {
  let finishSaving = () => {};
  changeIsSaving = new Promise((resolve) => (finishSaving = resolve));
  await planChangeBeforePharmacy();
  await press('Use this trip');
  await moveTo(pharmacy);
  expect(await screen.findByText('You are at')).toBeTruthy();

  await act(async () => finishSaving());
  await waitFor(() => expect(screen.queryByText('Changing…')).toBeNull());
  expect(await screen.findByText('You are at')).toBeTruthy();
  expect(listedStops()).toEqual(['1pharmacy', '2mall']);
});

it('says so when a change fails to save after a stop was reached', async () => {
  let finishSaving = () => {};
  changeIsSaving = new Promise((resolve) => (finishSaving = resolve));
  changeFails = true;
  await planChangeBeforePharmacy();
  await press('Use this trip');
  await moveTo(pharmacy);
  await act(async () => finishSaving());
  expect(await screen.findByText(/That plan is out of date/)).toBeTruthy();
  expect(listedStops()).toEqual(['1pharmacy', '2mall']);
});

const progressSaved = () => bodiesTo(`/trips/${tripId}/progress`);

it('asks at a stop whether it is done, and saves that before going on', async () => {
  addStop('gas');
  await startDriving();
  await moveTo(pharmacy);
  expect(await screen.findByRole('dialog', { name: 'You have reached gas' })).toBeTruthy();
  expect(progressSaved()).toEqual([]);

  await press('Mark done and continue');
  expect(await screen.findByText('Next stop')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(listedStops()).toEqual(['gasDone', '2mall']);
  expect(progressSaved()).toEqual([{ stopsDone: 1 }]);

  // The end of the trip needs no question.
  await moveTo(mall);
  expect(await screen.findByText('You have arrived')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(progressSaved()).toHaveLength(1);
});

it('asks once, and leaves a button for later when the driver stays', async () => {
  addStop('gas');
  await startDriving();
  await moveTo(pharmacy);
  await press('Not yet');
  await moveTo(pharmacy);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(progressSaved()).toEqual([]);
  await press('Mark done and continue');
  await waitFor(() => expect(progressSaved()).toEqual([{ stopsDone: 1 }]));
});

it('marks a stop as done when the driver just drives away', async () => {
  addStop('gas');
  await startDriving();
  await moveTo(pharmacy);
  await screen.findByRole('dialog');
  await moveTo({ ...pharmacy, lng: -52.74 });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(progressSaved()).toEqual([{ stopsDone: 1 }]);
});

it('goes on from the first stop that is not done', async () => {
  addStop('gas', true);
  await startDriving();
  expect(await screen.findByText('Next stop')).toBeTruthy();
  expect(listedStops()).toEqual(['gasDone', '2mall']);
  expect(bodiesTo('/directions')).toEqual([{ origin: start, stops: [mall] }]);
  expect(progressSaved()).toEqual([]);
});

it('keeps driving, and says so, when a finished stop cannot be saved', async () => {
  progressFails = true;
  addStop('gas');
  await startDriving();
  await moveTo(pharmacy);
  await press('Mark done and continue');
  const problem = /finished stop could not be saved/;
  expect(await screen.findByText(problem, {}, { timeout: 5000 })).toBeTruthy();
  expect(progressSaved()).toHaveLength(3);
  expect(screen.getByText('Next stop')).toBeTruthy();
}, 10_000);

it('starts on the roads picked with the plan, but not after the trip was changed', async () => {
  const [chosen] = (changedPlan as Extract<PlanResponse, { outcome: 'planned' }>).options;
  addStop('pharmacy');
  trip.stops[2]!.placeId = 'mall';
  open({ planned: chosen, keepToRoute: true });
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await screen.findByText('Next stop');
  const [{ roads }] = bodiesTo('/directions') as [{ roads: (typeof mall)[][] }];
  expect(roads).toHaveLength(2);
  expect(roads[0]![0]).toEqual(start);
  cleanup();

  sent = [];
  trip.stops[1]!.placeId = 'another pharmacy';
  open({ planned: chosen, keepToRoute: true });
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await screen.findByText('Next stop');
  expect(bodiesTo('/directions')).toEqual([{ origin: start, stops: [pharmacy, mall] }]);
});

it('waits for an answer in a simulated drive, and leaves the saved trip alone', async () => {
  durationS = 5;
  addStop('gas');
  open({ start: { title: 'Your location', location: start } });
  await press('Simulate this drive');
  await screen.findByRole('dialog', {}, { timeout: 4000 });
  // Longer than the simulated visit would take.
  await new Promise((resolve) => setTimeout(resolve, 3500));
  expect(screen.getByText('You are at')).toBeTruthy();
  await press('Mark done and continue');
  expect(await screen.findByText('You have arrived', {}, { timeout: 4000 })).toBeTruthy();
  expect(sent.some(({ method }) => method === 'PUT')).toBe(false);
  expect(statusChanges()).toEqual([{ status: 'active' }]);
}, 15_000);

it('keeps driving the old trip when a change cannot be saved', async () => {
  changeFails = true;
  open();
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await addPharmacy();
  await press('Use this trip');
  expect(await screen.findByText(/That plan is out of date/)).toBeTruthy();
  await press('Keep the trip as it is');
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

it('stops the simulated car while the driver changes the trip', async () => {
  durationS = 60;
  open({ start: { title: 'Your location', location: start } });
  await press('Simulate this drive');
  await press('Change trip');
  const panel = () => screen.getByText('Next stop').parentElement!.textContent;
  const before = panel();
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(panel()).toBe(before);

  await press('Keep the trip as it is');
  await waitFor(() => expect(panel()).not.toBe(before), { timeout: 3000 });
});

it('keeps the trip when the driver decides against the change', async () => {
  open();
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await addPharmacy();
  await press('Keep the trip as it is');
  expect(screen.queryByRole('button', { name: 'Use this trip' })).toBeNull();
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  expect(sent.some(({ method }) => method === 'PUT')).toBe(false);
});

it.each([
  ['an ended trip', tripWith('completed', null), /This trip has ended/],
  ['a trip whose places have expired', tripWith('confirmed', null), /no longer stored/],
])('does not start %s', async (_, stored, message) => {
  trip = stored;
  open();
  expect(await screen.findByText(message)).toBeTruthy();
  expect(statusChanges()).toEqual([]);
});
