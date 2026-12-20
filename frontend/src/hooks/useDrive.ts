import type { Coordinates, Route } from '@wayfinder/shared';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { DriveSession } from '../driving/drive-session';
import { simulateDrive, watchDevice, type SimulatedDrive } from '../driving/position-sources';
import type { DriveStop } from '../driving/route-progress';
import { getRoute } from '../services/directions.service';

const CHECK_MS = 5_000;

type DriveOptions = {
  stops: DriveStop[];
  nextNumber: number;
  simulatedStart?: Coordinates;
  chosenRoute?: Route;
};

/** Follows the device, or a simulated car if `simulatedStart` is given, while on screen. */
export function useDrive({ stops, nextNumber, simulatedStart, chosenRoute }: DriveOptions) {
  const [session] = useState(
    () =>
      new DriveSession(stops, getRoute, {
        nextNumber,
        chosenRoute,
        isSimulated: simulatedStart !== undefined,
      }),
  );
  const state = useSyncExternalStore(session.subscribe, session.getState);
  const simulation = useRef<SimulatedDrive>(undefined);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const source = simulatedStart
      ? (simulation.current = simulateDrive(session, simulatedStart, getRoute))
      : watchDevice(session);
    const timer = setInterval(() => session.tick(), CHECK_MS);
    return () => {
      source.stop();
      clearInterval(timer);
    };
  }, [session, simulatedStart, attempt]);

  return {
    state,
    session,
    takeWrongTurn: useCallback(() => simulation.current?.takeWrongTurn(), []),
    setPaused: useCallback((isPaused: boolean) => simulation.current?.setPaused(isPaused), []),
    retryLocation: useCallback(() => setAttempt((count) => count + 1), []),
  };
}
