import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DriveSession } from '../src/driving/drive-session';
import { watchDevice, type PositionSource } from '../src/driving/position-sources';

/** Every time the page asked the phone for positions, and whether it still listens. */
let watches: { onFix: PositionCallback; onError: PositionErrorCallback; isOn: boolean }[];
let session: DriveSession;
let source: PositionSource;
let visibility: DocumentVisibilityState;

const report = (lat: number) =>
  watches.at(-1)!.onFix({
    coords: { latitude: lat, longitude: -52.7, accuracy: 5 },
    timestamp: Date.now(),
  } as GeolocationPosition);
const fail = (code: number) =>
  watches.at(-1)!.onError({ code, PERMISSION_DENIED: 1 } as GeolocationPositionError);
const listening = () => watches.filter(({ isOn }) => isOn).length;

beforeEach(() => {
  vi.useFakeTimers();
  watches = [];
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.stubGlobal('navigator', {
    geolocation: {
      watchPosition: (onFix: PositionCallback, onError: PositionErrorCallback) =>
        watches.push({ onFix, onError, isOn: true }),
      clearWatch: (id: number) => (watches[id - 1]!.isOn = false),
    },
  });
  session = new DriveSession([], async () => Promise.reject(new Error('Not needed here')));
  source = watchDevice(session);
});
afterEach(() => {
  source.stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('asks the phone again when it goes silent, and follows the car from there', () => {
  report(47.5);
  vi.advanceTimersByTime(60_000);
  expect(watches.length).toBeGreaterThan(1);
  expect(listening()).toBe(1);

  report(47.6);
  expect(session.getState().fix?.location.lat).toBe(47.6);
});

it('leaves a phone alone that keeps reporting', () => {
  for (let i = 0; i < 60; i++) {
    report(47.5 + i / 1000);
    vi.advanceTimersByTime(1_000);
  }
  expect(watches).toHaveLength(1);
});

it('asks again at once when the page is back in view', () => {
  report(47.5);
  visibility = 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(60_000);
  expect(watches).toHaveLength(1);

  visibility = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  expect(watches).toHaveLength(2);
  expect(listening()).toBe(1);
});

it('keeps looking while there is no position, but not after a refusal', () => {
  fail(3);
  expect(session.getState().locationProblem).toBe('unavailable');
  vi.advanceTimersByTime(20_000);
  expect(watches.length).toBeGreaterThan(1);

  fail(1);
  const asked = watches.length;
  vi.advanceTimersByTime(60_000);
  expect(watches).toHaveLength(asked);
  expect(session.getState().locationProblem).toBe('denied');
});

it('stops listening for good when the drive ends', () => {
  source.stop();
  vi.advanceTimersByTime(60_000);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(watches).toHaveLength(1);
  expect(listening()).toBe(0);
});
