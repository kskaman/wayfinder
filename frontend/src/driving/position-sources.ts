import type { Coordinates } from '@wayfinder/shared';
import type { DriveSession, GetRoute } from './drive-session';
import { measureRoute, pointAt, pointBeside, type DriveRoute } from './route-progress';

/** Two ways to feed positions into a drive. The drive itself cannot tell them apart. */
export type PositionSource = { stop: () => void };

/** A phone reports about once a second. After this long without a word, it is asked again. */
const SILENT_MS = 15_000;
const CHECK_SILENCE_MS = 5_000;
/** Shorter than the above, so that a phone without a position is noticed before it is asked again. */
const POSITION_TIMEOUT_MS = 10_000;

/**
 * Listens to the device. A phone can stop reporting without an error, for example after a long
 * wait in a parked car or after the page was hidden. Only asking it again brings the position back.
 */
export function watchDevice(session: DriveSession): PositionSource {
  if (!('geolocation' in navigator)) {
    session.onLocationProblem('unavailable');
    return { stop: () => {} };
  }
  let id: number | undefined;
  let heardAt = 0;
  let isDenied = false;

  const stopListening = () => {
    if (id !== undefined) navigator.geolocation.clearWatch(id);
  };
  const listen = () => {
    stopListening();
    heardAt = Date.now();
    id = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        heardAt = Date.now();
        session.onFix({
          location: { lat: coords.latitude, lng: coords.longitude },
          accuracyM: coords.accuracy,
          at: timestamp,
        });
      },
      (error) => {
        isDenied = error.code === error.PERMISSION_DENIED;
        session.onLocationProblem(isDenied ? 'denied' : 'unavailable');
      },
      { enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS, maximumAge: 2_000 },
    );
  };
  const canListen = () => document.visibilityState === 'visible' && !isDenied;
  const onVisibilityChange = () => {
    if (canListen()) listen();
  };

  listen();
  document.addEventListener('visibilitychange', onVisibilityChange);
  const timer = setInterval(() => {
    if (canListen() && Date.now() - heardAt >= SILENT_MS) listen();
  }, CHECK_SILENCE_MS);
  return {
    stop: () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopListening();
    },
  };
}

export const SIMULATED_SPEED = 10;
const TICK_MS = 250;
/** A visit takes a few seconds to watch, while the simulated clock moves on by its full length. */
const VISIT_TICKS = 3_000 / TICK_MS;
const WRONG_TURN_M = 800;

export type SimulatedDrive = PositionSource & {
  takeWrongTurn: () => void;
  setPaused: (isPaused: boolean) => void;
};

/** Drives along the planned route, for demonstrations. It must always be labelled on screen. */
export function simulateDrive(
  session: DriveSession,
  start: Coordinates,
  getRoute: GetRoute,
): SimulatedDrive {
  let location = start;
  let at = Date.now();
  let visitTicks = 0;
  let isPaused = false;
  /** The route being followed. It differs from the planned one during a wrong turn. */
  let following: DriveRoute | undefined;
  let alongM = 0;
  let wrongTurn: { route: DriveRoute; insteadOf: DriveRoute } | undefined;

  const follow = (route: DriveRoute, fromM: number) => {
    if (route === following) return;
    following = route;
    alongM = fromM;
  };

  const drive = (route: DriveRoute, legIndex: number) => {
    const { startM, endM, durationS } = route.legs[legIndex]!;
    const stepS = (TICK_MS / 1000) * SIMULATED_SPEED;
    alongM = Math.min(endM, alongM + ((endM - startM) / (durationS || 1)) * stepS);
    location = pointAt(route, alongM);
    at += stepS * 1000;
  };

  const tick = () => {
    if (isPaused) return;
    const { route, progress } = session.getState();
    if (progress.phase === 'arrived') return stop();

    if (route && progress.phase === 'at_stop') {
      at += (route.stops[progress.legIndex]!.visitS * 1000) / VISIT_TICKS;
      visitTicks += 1;
      if (visitTicks >= VISIT_TICKS) {
        visitTicks = 0;
        session.leaveStop();
      }
    } else if (route) {
      const isLost = wrongTurn?.insteadOf === route;
      const isBackOnRoute =
        isLost && alongM >= wrongTurn!.route.legs[0]!.endM && progress.offRouteFixes === 0;
      if (!isLost || isBackOnRoute) {
        wrongTurn = undefined;
        follow(route, progress.alongM);
      }
      drive(wrongTurn?.route ?? route, wrongTurn ? 0 : progress.legIndex);
    }
    session.onFix({ location, accuracyM: 5, at });
  };

  const timer = setInterval(tick, TICK_MS);
  const stop = () => clearInterval(timer);

  const takeWrongTurn = () => {
    const { route, progress } = session.getState();
    if (!route || wrongTurn || progress.phase !== 'driving') return;
    // A real road to a point beside the route, so the car does not drive through houses.
    const target = pointBeside(location, pointAt(route, alongM + 50), WRONG_TURN_M);
    const stops = [{ number: 0, label: 'wrong turn', placeId: '', location: target, visitS: 0 }];
    const origin = location;
    getRoute(origin, stops)
      .then((detour) => {
        wrongTurn = { route: measureRoute(origin, stops, detour), insteadOf: route };
        follow(wrongTurn.route, 0);
      })
      // Nothing to show: the car simply stays on the route, and the button can be pressed again.
      .catch(() => {});
  };

  tick();
  const setPaused = (paused: boolean) => {
    isPaused = paused;
  };
  return { stop, takeWrongTurn, setPaused };
}
