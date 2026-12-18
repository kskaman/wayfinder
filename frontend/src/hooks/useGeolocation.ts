import type { Coordinates } from '@wayfinder/shared';
import { useCallback, useState } from 'react';

export type GeolocationState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'located'; coordinates: Coordinates; accuracyM: number }
  | { status: 'failed'; reason: 'denied' | 'unavailable' | 'timeout' | 'unsupported' };

const FAILURE_REASONS = { 1: 'denied', 2: 'unavailable', 3: 'timeout' } as const;

/** Asks for the location only when `locate` is called, never on page load. */
export function useGeolocation() {
  const [state, setState] = useState<GeolocationState>({ status: 'idle' });

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState({ status: 'failed', reason: 'unsupported' });
      return;
    }
    setState({ status: 'locating' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        setState({
          status: 'located',
          coordinates: { lat: coords.latitude, lng: coords.longitude },
          accuracyM: coords.accuracy,
        }),
      (error) =>
        setState({
          status: 'failed',
          reason: FAILURE_REASONS[error.code as 1 | 2 | 3] ?? 'unavailable',
        }),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  }, []);

  const reset = useCallback(() => setState({ status: 'idle' }), []);

  return { state, locate, reset };
}
