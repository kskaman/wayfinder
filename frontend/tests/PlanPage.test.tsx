import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SECOND_CHANCE_MS } from '../src/hooks/useGeolocation';
import { PlanPage } from '../src/pages/PlanPage';

/** The device, as the page last asked it. */
let device: { found: () => void; fails: (code: 1 | 2 | 3) => void };
const watchPosition = vi.fn((onFound: PositionCallback, onError?: PositionErrorCallback | null) => {
  const coords = { latitude: 47.56, longitude: -52.71, accuracy: 18.4 };
  device = {
    found: () => act(() => onFound({ coords } as GeolocationPosition)),
    fails: (code) => act(() => onError?.({ code } as GeolocationPositionError)),
  };
  return 7;
});
const clearWatch = vi.fn();

beforeEach(() => {
  vi.stubGlobal('fetch', async () => Response.json({}));
  vi.stubGlobal('navigator', { ...navigator, geolocation: { watchPosition, clearWatch } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlanPage />
    </QueryClientProvider>,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('finds the location when the page opens, then stops watching it', () => {
  expect(screen.getByText('Finding your location…')).toBeTruthy();
  expect(screen.getByText('Waiting for your location.')).toBeTruthy();
  device.found();

  expect(screen.getByText('Your location')).toBeTruthy();
  expect(screen.getByText('Accurate to about 18 m')).toBeTruthy();
  expect(watchPosition).toHaveBeenCalledOnce();
  expect(clearWatch).toHaveBeenCalledWith(7);
});

it('offers a typed starting place at once when location access is denied', () => {
  device.fails(1);
  expect(screen.getByText(/Location access is blocked/)).toBeTruthy();
  expect(screen.getByRole('textbox', { name: 'Starting place' })).toBeTruthy();
});

it('shows no error when the device finds the location after a first problem', () => {
  device.fails(2);
  expect(screen.getByText('Finding your location…')).toBeTruthy();
  expect(screen.queryByText(/could not find its location/)).toBeNull();

  device.found();
  expect(screen.getByText('Your location')).toBeTruthy();
});

it('says so when the location is still missing after a second chance, and can try again', () => {
  vi.useFakeTimers();
  device.fails(2);
  act(() => vi.advanceTimersByTime(SECOND_CHANCE_MS));
  expect(screen.getByText(/could not find its location/)).toBeTruthy();
  expect(clearWatch).toHaveBeenCalledWith(7);

  act(() => screen.getByRole('button', { name: 'Use my current location' }).click());
  device.found();
  expect(screen.getByText('Your location')).toBeTruthy();
});

it('stops looking for the location when the user types a starting place instead', async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Enter a starting place instead' }));
  expect(clearWatch).toHaveBeenCalledWith(7);
  expect(screen.getByRole('textbox', { name: 'Starting place' })).toBeTruthy();
});
