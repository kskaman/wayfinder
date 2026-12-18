import type { TripDetail } from '@wayfinder/shared';
import { useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { SIMULATED_SPEED } from '../../driving/position-sources';
import type { DriveStop } from '../../driving/route-progress';
import { clearNextStop, saveNextStop } from '../../driving/saved-progress';
import { useDrive } from '../../hooks/useDrive';
import { useUpdateTrip } from '../../hooks/useTrips';
import type { Start } from '../location/StartPoint';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';
import { Notice } from '../ui/Notice';
import { DriveLayout } from './DriveLayout';
import { DriveNotices } from './DriveNotices';
import { DrivePanel } from './DrivePanel';
import { StopList } from './StopList';

type ActiveDriveProps = {
  trip: TripDetail;
  stops: DriveStop[];
  /** Given for a simulated drive, which never changes the saved trip. */
  simulatedStart?: Start;
  onStop: () => void;
};

export function ActiveDrive({ trip, stops, simulatedStart, onStop }: ActiveDriveProps) {
  const navigate = useNavigate();
  const drive = useDrive(stops, simulatedStart?.location);
  const { mutate: updateTrip, ...update } = useUpdateTrip();
  const { fix, route, progress } = drive.state;
  const { phase } = progress;
  const isSimulated = simulatedStart !== undefined;
  const hasArrived = phase === 'arrived';

  const remaining = route?.stops ?? stops;
  const nextNumber = remaining[progress.legIndex]!.number;

  useEffect(() => {
    if (!isSimulated) saveNextStop(trip.id, nextNumber);
  }, [isSimulated, trip.id, nextNumber]);

  const complete = useCallback(
    () =>
      updateTrip(
        { tripId: trip.id, status: 'completed' },
        { onSuccess: () => clearNextStop(trip.id) },
      ),
    [updateTrip, trip.id],
  );
  useEffect(() => {
    if (hasArrived && !isSimulated) complete();
  }, [hasArrived, isSimulated, complete]);

  const endTrip = () =>
    updateTrip(
      { tripId: trip.id, status: 'cancelled' },
      {
        onSuccess: () => {
          clearNextStop(trip.id);
          void navigate('/history');
        },
      },
    );

  return (
    <DriveLayout stops={remaining} path={route?.path} vehicle={fix?.location}>
      {isSimulated && (
        <Notice>
          <strong>Simulated drive</strong>, {SIMULATED_SPEED} times normal speed. This is not your
          real position or the real time.
        </Notice>
      )}
      <h1 className="sr-only">Driving</h1>
      <DrivePanel state={drive.state} arriveBy={trip.arriveBy} />
      <DriveNotices state={drive.state} onRetryLocation={drive.retryLocation} />

      {phase === 'at_stop' && (
        <Button className="w-full" onClick={drive.leaveStop}>
          Continue to the next stop
        </Button>
      )}
      <StopList stops={stops} nextNumber={hasArrived ? Infinity : nextNumber} />

      {update.isError && (
        <div className="space-y-3">
          <Notice tone="danger">{update.error.message}</Notice>
          {hasArrived && (
            <Button variant="secondary" onClick={complete}>
              Mark as completed again
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-line pt-6">
        {phase === 'driving' && route && !isSimulated && (
          <Button variant="secondary" onClick={drive.reachStop}>
            I am at this stop
          </Button>
        )}
        {phase === 'driving' && route && isSimulated && (
          <Button variant="secondary" onClick={drive.takeWrongTurn}>
            Take a wrong turn
          </Button>
        )}
        {isSimulated ? (
          <Button variant="secondary" onClick={onStop}>
            {hasArrived ? 'Back to the trip' : 'Stop simulation'}
          </Button>
        ) : hasArrived ? (
          <ButtonLink to="/history" variant="secondary">
            See your trips
          </ButtonLink>
        ) : (
          <ConfirmButton
            label="End trip"
            confirmLabel="End trip now"
            disabled={update.isPending}
            onConfirm={endTrip}
          />
        )}
      </div>
    </DriveLayout>
  );
}
