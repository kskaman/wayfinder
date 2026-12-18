import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PlanResponse, TripDetail, TripStatus } from '@wayfinder/shared';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DrivePage } from '../src/pages/DrivePage';

const tripId = '00000000-0000-4000-8000-000000000001';
const start = { lat: 47.56, lng: -52.71 };
const mall = { lat: 47.56, lng: -52.75 };
const createdAt = '2026-12-18T20:00:00.000Z';

const tripWith = (status: TripStatus, location: TripDetail['stops'][number]['location']) => {
  const stop = { placeId: 'place', placeSource: 'simulated' as const, visitS: 0 };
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
const changedPlan: PlanResponse = {
  conversationId: accepted.conversationId,
  source: 'simulated',
  outcome: 'planned',
  departAt: createdAt,
  arriveBy: null,
  optionsCompared: 1,
  cannotVerify: [],
  runnerUp: null,
  options: [
    {
      planId: accepted.planId,
      itinerary: {
        stops: [planStop('pharmacy', pharmacy, 15), planStop('mall', mall, 0)],
        drivingS: 300,
        distanceM: 3000,
        checks: [],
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
};

let trip: TripDetail;
let changeFails = false;
let durationS: number;
let sent: { method: string; path: string; body?: unknown }[];
let device: { onFix: PositionCallback; onError: PositionErrorCallback } | undefined;

beforeEach(() => {
  trip = tripWith('confirmed', mall);
  durationS = 300;
  sent = [];
  device = undefined;
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { method = 'GET', body } = init ?? {};
    const path = url.replace('/api/v1', '');
    if (method !== 'GET') sent.push({ method, path, body: body && JSON.parse(String(body)) });
    if (path === '/directions') {
      const leg = { distanceM: 3003, durationS };
      const { stops } = JSON.parse(String(body)) as { stops: { location: typeof mall }[] };
      const route = {
        distanceM: leg.distanceM * stops.length,
        durationS: durationS * stops.length,
        legs: stops.map(() => leg),
        path: [start, ...stops.map(({ location }) => location)],
        traffic: null,
      };
      return Response.json({
        source: 'simulated',
        route,
        stops: stops.map(() => ({ accessibleParking: 'not_required' })),
      });
    }
    if (path === '/plans') return Response.json(changedPlan);
    if (method === 'PUT' && changeFails) {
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
  await press('Start driving');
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

it('explains what to do when location is refused', async () => {
  open();
  await press('Start driving');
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
  expect(await screen.findByText('Where you planned this trip from')).toBeTruthy();
  await press('Start simulated drive');
  expect(await screen.findByText('Simulated drive')).toBeTruthy();
  expect(await screen.findByText('Next stop')).toBeTruthy();
  expect(statusChanges()).toEqual([]);
  expect(device).toBeUndefined();
  await press('Stop simulation');
  expect(await screen.findByText('Drive this trip')).toBeTruthy();
});

it('does not complete the saved trip when a simulated drive arrives', async () => {
  durationS = 5;
  open({ start: { title: 'Your location', location: start } });
  await press('Start simulated drive');
  expect(await screen.findByText('You have arrived', {}, { timeout: 4000 })).toBeTruthy();
  expect(statusChanges()).toEqual([]);
});

const addPharmacy = async () => {
  await press('Change trip');
  await userEvent.type(screen.getByLabelText('What should change?'), 'Add a pharmacy{Enter}');
  await screen.findByRole('button', { name: 'Use this trip' });
};
const bodiesTo = (path: string) => sent.filter((r) => r.path === path).map((r) => r.body);

it('changes the trip on the road only after the driver accepts it', async () => {
  open();
  await press('Start driving');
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

it('keeps a change in a simulated drive out of the saved trip, and builds on it', async () => {
  open({ start: { title: 'Your location', location: start } });
  await press('Start simulated drive');
  await addPharmacy();
  expect(screen.getByText(/Paused while you change the trip/)).toBeTruthy();
  await press('Use this trip');
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
  expect(sent.some(({ method }) => method === 'PUT' || method === 'PATCH')).toBe(false);

  await addPharmacy();
  expect(bodiesTo('/plans')[1]).toMatchObject({ drive: { basedOn: accepted } });
});

it('says which stops were already visited when the trip is changed', async () => {
  const [origin, end] = trip.stops;
  trip.stops = [
    origin!,
    { ...end!, kind: 'waypoint', label: 'gas', placeId: 'gas', location: pharmacy },
    { ...end!, position: 2 },
  ];
  open();
  await press('Start driving');
  await screen.findByText('Finding your position…');
  await moveTo(start);
  await press('I am at this stop');
  await addPharmacy();
  expect(bodiesTo('/plans')).toMatchObject([{ drive: { visitedPlaceIds: ['gas'] } }]);

  await press('Use this trip');
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(3));
});

it('keeps driving the old trip when a change cannot be saved', async () => {
  changeFails = true;
  open();
  await press('Start driving');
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
  await press('Start simulated drive');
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
  await press('Start driving');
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
  expect(screen.queryByRole('button', { name: 'Start driving' })).toBeNull();
});
