import { Route } from 'lucide-react';
import type { DriveState } from '../../driving/drive-session';
import { OFF_ROUTE_FIXES } from '../../driving/route-progress';
import { formatDuration, formatTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { Eyebrow } from '../ui/Eyebrow';
import { Notice } from '../ui/Notice';

type DriveNoticesProps = { state: DriveState; onRetryLocation: () => void };

export function DriveNotices({ state, onRetryLocation }: DriveNoticesProps) {
  const { route, progress, change, routeError, locationProblem, isWeakSignal } = state;
  const isOffRoute = progress.offRouteFixes >= OFF_ROUTE_FIXES;

  return (
    <div className="space-y-3 empty:hidden">
      {locationProblem === 'denied' && (
        <>
          <Notice tone="danger">
            Wayfinder cannot see your position. Allow location for this site in your browser, then
            try again.
          </Notice>
          <Button variant="secondary" onClick={onRetryLocation}>
            Try again
          </Button>
        </>
      )}
      {locationProblem === 'unavailable' && (
        <Notice>Your position is not available right now. Still looking.</Notice>
      )}
      {isWeakSignal && !locationProblem && (
        <Notice>Weak location signal. Times may be out of date.</Notice>
      )}
      {routeError ? (
        <Notice tone="danger">
          {routeError} {route ? 'Showing the last route.' : ''} Trying again shortly.
        </Notice>
      ) : isOffRoute ? (
        <Notice>You left the route. Finding a new one…</Notice>
      ) : (
        change && (
          <div role="status" className="space-y-1 rounded-2xl bg-accent-soft p-4">
            <Eyebrow icon={Route} className="text-accent-text">
              Route update
            </Eyebrow>
            <p className="text-lg font-semibold tracking-tight">
              {change.reason === 'left_route' ? 'New route found' : 'Travel times have changed'}
            </p>
            <p className="text-sm">
              You now arrive at {formatTime(change.arriveAt)}
              {describeDifference(change.laterByS)}.
            </p>
          </div>
        )
      )}
    </div>
  );
}

function describeDifference(laterByS: number) {
  if (Math.abs(laterByS) < 60) return ', about the same as before';
  return `, ${formatDuration(Math.abs(laterByS))} ${laterByS > 0 ? 'later' : 'earlier'}`;
}
