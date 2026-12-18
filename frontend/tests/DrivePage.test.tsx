import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { TripDetail, TripStatus } from '@wayfinder/shared';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DrivePage } from '../src/pages/DrivePage';

const tripId = '00000000-0000-4000-8000-000000000001';
const start = { lat: 47.56, lng: -52.71 };
const mall = { lat: 47.56, lng: -52.75 };
const createdAt = '2026-12-18T20:00:00.000Z';

const tripWith = (status: TripStatus, location: TripDetail['stops'][number]['location']) => {
  const stop = { placeId: null, placeSource: null, visitS: 0 };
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

let trip: TripDetail;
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
    if (path === '/config') return Response.json({ mapsProvider: 'simulated' });
    if (path === '/directions') {
      const leg = { distanceM: 3003, durationS };
      const route = { ...leg, legs: [leg], path: [start, mall], trafficIncluded: false };
      return Response.json({
        source: 'simulated',
        route,
        stops: [{ accessibleParking: 'not_required' }],
      });
    }
    if (method === 'PATCH') trip = { ...trip, ...JSON.parse(String(body)) };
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

it.each([
  ['an ended trip', tripWith('completed', mall), /This trip has ended/],
  ['a trip whose places have expired', tripWith('confirmed', null), /no longer stored/],
])('does not start %s', async (_, stored, message) => {
  trip = stored;
  open();
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Start driving' })).toBeNull();
});
