import type { Coordinates } from '@wayfinder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

type Position = { location: Coordinates; accuracyM: number };

export type GeolocationState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'located'; coordinates: Coordinates; accuracyM: number }
  | { status: 'failed'; reason: 'denied' | 'unavailable' | 'timeout' | 'unsupported' };

const FAILURE_REASONS = { 1: 'denied', 2: 'unavailable', 3: 'timeout' } as const;
/** Devices often report a problem first and find the location a moment later. */
export const SECOND_CHANCE_MS = 10_000;

/** Finds the location once. Nothing is asked until `locate` is called. */
export function useGeolocation() {
  const [state, setState] = useState<GeolocationState>({ status: 'idle' });
  /** The last place found. It stays on the map when the user starts from somewhere else. */
  const [position, setPosition] = useState<Position>();
  const stopRef = useRef<() => void>(undefined);

  const stop = useCallback(() => {
    stopRef.current?.();
    stopRef.current = undefined;
  }, []);
  useEffect(() => stop, [stop]);

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState({ status: 'failed', reason: 'unsupported' });
      return;
    }
    stop();
    setState({ status: 'locating' });

    let giveUp: ReturnType<typeof setTimeout> | undefined;
    const finish = (result: GeolocationState) => {
      stop();
      setState(result);
    };
    // Watching goes on after a temporary problem. Asking for one position would end there.
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const coordinates = { lat: coords.latitude, lng: coords.longitude };
        const accuracyM = coords.accuracy;
        setPosition({ location: coordinates, accuracyM });
        finish({ status: 'located', coordinates, accuracyM });
      },
      (error) => {
        const reason = FAILURE_REASONS[error.code as 1 | 2 | 3];
        if (reason === 'denied') return finish({ status: 'failed', reason });
        giveUp ??= setTimeout(() => finish({ status: 'failed', reason }), SECOND_CHANCE_MS);
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
    stopRef.current = () => {
      navigator.geolocation.clearWatch(id);
      clearTimeout(giveUp);
    };
  }, [stop]);

  const reset = useCallback(() => {
    stop();
    setState({ status: 'idle' });
  }, [stop]);

  return { state, position, locate, reset };
}
