import type { SaveTripRequest, TripDetail } from '@wayfinder/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import type { DriveSession } from '../../driving/drive-session';
import { SIMULATED_SPEED } from '../../driving/position-sources';
import { pathUntil, type DriveStop } from '../../driving/route-progress';
import { clearNextStop, saveNextStop } from '../../driving/saved-progress';
import { useDrive } from '../../hooks/useDrive';
import { useChangeTrip, useUpdateTrip } from '../../hooks/useTrips';
import type { Start } from '../location/StartPoint';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';
import { Notice } from '../ui/Notice';
import { ChangeTrip, type AcceptedChange } from './ChangeTrip';
import { DriveLayout } from './DriveLayout';
import { DriveNotices } from './DriveNotices';
import { DrivePanel } from './DrivePanel';
import { StopList } from './StopList';

type ActiveDriveProps = {
  trip: TripDetail;
  stops: DriveStop[];
  nextNumber: number;
  /** Given for a simulated drive, which never changes the saved trip. */
  simulatedStart?: Start;
  onStop: () => void;
};

export function ActiveDrive({ trip, simulatedStart, onStop, ...first }: ActiveDriveProps) {
  const navigate = useNavigate();
  const drive = useDrive(first.stops, first.nextNumber, simulatedStart?.location);
  const { session, setPaused } = drive;
  const { mutate: updateTrip, ...update } = useUpdateTrip();
  const changeTrip = useChangeTrip();
  const { stops, nextNumber, fix, route, progress } = drive.state;
  const { phase } = progress;
  const isSimulated = simulatedStart !== undefined;
  const hasArrived = phase === 'arrived';

  /** The trip on screen. A simulated drive can differ from the saved trip after a change. */
  const [arriveBy, setArriveBy] = useState(trip.arriveBy);
  const [basedOn, setBasedOn] = useState<SaveTripRequest>();
  /** The next stop when the change was started. Reaching it makes the change out of date. */
  const [changingAt, setChangingAt] = useState<number>();
  const isChanging = changingAt === nextNumber && phase !== 'arrived';

  useEffect(() => setPaused(isChanging), [setPaused, isChanging]);

  const driven = useMemo(
    () => route && pathUntil(route, progress.alongM),
    [route, progress.alongM],
  );

  const openChange = () => {
    changeTrip.reset();
    setChangingAt(nextNumber);
  };
  const accept = ({ request, option, arriveBy }: AcceptedChange) => {
    const apply = () => {
      session.changeStops(
        option.itinerary.stops.map(({ label, place, arriveAt, leaveAt }) => ({
          label,
          placeId: place.placeId,
          location: place.location,
          visitS: (Date.parse(leaveAt) - Date.parse(arriveAt)) / 1000,
        })),
      );
      setArriveBy(arriveBy);
      setChangingAt(undefined);
    };
    if (isSimulated) {
      setBasedOn(request);
      apply();
    } else {
      changeTrip.mutate({ tripId: trip.id, ...request }, { onSuccess: apply });
    }
  };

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
    <DriveLayout
      stops={route?.stops ?? stops}
      route={route}
      vehicle={fix?.location}
      driven={driven}
    >
      {isSimulated && (
        <Notice>
          <strong>Simulated drive</strong>, {SIMULATED_SPEED} times normal speed. Not your real
          position or time.{isChanging && ' Paused while you change the trip.'}
        </Notice>
      )}
      <h1 className="sr-only">Driving</h1>
      <DrivePanel state={drive.state} arriveBy={arriveBy} />
      <DriveNotices state={drive.state} onRetryLocation={drive.retryLocation} />

      {phase === 'at_stop' && (
        <Button variant="go" className="w-full" onClick={() => session.leaveStop()}>
          Continue to the next stop
        </Button>
      )}
      {isChanging && fix && (
        <ChangeTrip
          position={fix.location}
          drive={{ tripId: trip.id, visitedPlaceIds: listVisited(session), basedOn }}
          isSaving={changeTrip.isPending}
          saveError={changeTrip.error?.message}
          onAccept={accept}
          onClose={() => setChangingAt(undefined)}
        />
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

      <div className="flex flex-wrap gap-2 *:flex-1">
        {route && !hasArrived && !isChanging && session.stopsLeft().length > 0 && (
          <Button variant="secondary" onClick={openChange}>
            Change trip
          </Button>
        )}
        {phase === 'driving' && route && !isSimulated && (
          <Button variant="secondary" onClick={() => session.reachStop()}>
            I am at this stop
          </Button>
        )}
        {phase === 'driving' && route && isSimulated && !isChanging && (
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

function listVisited(session: DriveSession) {
  const left = session.stopsLeft();
  const { stops } = session.getState();
  return stops.filter((stop) => !left.includes(stop)).map((stop) => stop.placeId);
}
