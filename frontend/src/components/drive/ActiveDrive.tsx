import type { Route, SaveTripRequest, TripDetail } from '@wayfinder/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { SIMULATED_SPEED } from '../../driving/position-sources';
import { OFF_ROUTE_FIXES, type DriveStop } from '../../driving/route-progress';
import { useDrive } from '../../hooks/useDrive';
import { useChangeTrip, useSaveProgress, useUpdateTrip } from '../../hooks/useTrips';
import { useWakeLock } from '../../hooks/useWakeLock';
import type { Start } from '../location/StartPoint';
import { Button, ButtonLink } from '../ui/Button';
import { ConfirmButton } from '../ui/ConfirmButton';
import { Notice } from '../ui/Notice';
import { ArrivalDialog } from './ArrivalDialog';
import { ChangeTrip, type AcceptedChange } from './ChangeTrip';
import { DriveLayout } from './DriveLayout';
import { DriveNotices } from './DriveNotices';
import { DrivePanel } from './DrivePanel';
import { SimulateDrive } from './SimulateDrive';
import { StopList } from './StopList';
import { TurnHeadsUp } from './TurnHeadsUp';

type ActiveDriveProps = {
  trip: TripDetail;
  stops: DriveStop[];
  nextNumber: number;
  /** Given for a simulated drive, which never changes the saved trip. */
  simulatedStart?: Start;
  /** Where the trip was planned from. */
  plannedStart?: Start;
  /** The route shown with the plan. It stays on the map until the drive has its own. */
  plannedRoute?: Route;
  /** True when the driver picked that route. The drive keeps to it until the driver leaves it. */
  keepToRoute: boolean;
  onSimulate: (start: Start) => void;
  onStopSimulation: () => void;
};

export function ActiveDrive(props: ActiveDriveProps) {
  const { trip, simulatedStart, plannedStart, plannedRoute, keepToRoute, ...rest } = props;
  const { onSimulate, onStopSimulation, ...first } = rest;
  const navigate = useNavigate();
  const drive = useDrive({
    ...first,
    simulatedStart: simulatedStart?.location,
    chosenRoute: keepToRoute ? plannedRoute : undefined,
  });
  const { session, setPaused } = drive;
  const { mutate: updateTrip, ...update } = useUpdateTrip();
  const changeTrip = useChangeTrip();
  const { mutate: saveProgress, ...saving } = useSaveProgress();
  const { stops, nextNumber, fix, route, progress } = drive.state;
  const { phase } = progress;
  const isSimulated = simulatedStart !== undefined;
  const hasArrived = phase === 'arrived';
  // A phone that locks itself stops giving the page its position.
  useWakeLock(!hasArrived);

  /** The trip on screen. A simulated drive can differ from the saved trip after a change. */
  const [arriveBy, setArriveBy] = useState(trip.arriveBy);
  const [basedOn, setBasedOn] = useState<SaveTripRequest>();
  /** How many stops were visited when the change was started. One more makes it out of date. */
  const [changingAt, setChangingAt] = useState<number>();
  const visited = session.visitedStops();
  const isOutdated = changingAt !== undefined && changingAt !== visited.length;
  const isChanging = changingAt !== undefined && (!isOutdated || changeTrip.isPending);

  /** The stop at which the driver answered "Not yet". */
  const [stayingAt, setStayingAt] = useState<number>();
  const isAsking = phase === 'at_stop' && !isChanging && stayingAt !== nextNumber;

  useEffect(() => setPaused(isChanging || isAsking), [setPaused, isChanging, isAsking]);

  // After arrival the map stops following the car, which also clears the line driven so far.
  const car = useMemo(
    () =>
      fix &&
      !hasArrived && {
        location: fix.location,
        route,
        alongM: progress.alongM,
        isOnRoute: route !== undefined && phase === 'driving' && progress.offRouteFixes === 0,
        // One stray reading is not a wrong turn, so the line waits until it is certain.
        isOffRoute: phase === 'driving' && progress.offRouteFixes >= OFF_ROUTE_FIXES,
      },
    [fix, hasArrived, route, phase, progress],
  );

  const openChange = () => {
    changeTrip.reset();
    setChangingAt(visited.length);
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
        changingAt,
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

  // While a change is being saved, the stops on screen can still differ from the saved ones.
  const canSaveProgress = !isSimulated && !changeTrip.isPending && nextNumber > first.nextNumber;
  useEffect(() => {
    if (canSaveProgress) saveProgress({ tripId: trip.id, stopsDone: nextNumber - 1 });
  }, [canSaveProgress, saveProgress, trip.id, nextNumber]);

  const complete = useCallback(
    () => updateTrip({ tripId: trip.id, status: 'completed' }),
    [updateTrip, trip.id],
  );
  useEffect(() => {
    if (hasArrived && !isSimulated) complete();
  }, [hasArrived, isSimulated, complete]);

  const endTrip = () =>
    updateTrip(
      { tripId: trip.id, status: 'cancelled' },
      { onSuccess: () => void navigate('/history') },
    );

  return (
    <DriveLayout
      stops={hasArrived ? stops : (route?.stops ?? stops)}
      // The last route covers only the end of the trip, so the map shows just the stops.
      route={hasArrived ? undefined : (route ?? plannedRoute)}
      start={car || hasArrived ? undefined : (simulatedStart ?? plannedStart)}
      car={car || undefined}
    >
      {isSimulated && (
        <Notice>
          <strong>Simulated drive</strong>, {SIMULATED_SPEED} times normal speed. Not your real
          position or time.{isChanging && ' Paused while you change the trip.'}
        </Notice>
      )}
      <h1 className="sr-only">Driving</h1>
      {route && <TurnHeadsUp route={route} progress={progress} />}
      <DrivePanel state={drive.state} arriveBy={arriveBy} />
      <DriveNotices state={drive.state} onRetryLocation={drive.retryLocation} />

      {isAsking && (
        <ArrivalDialog
          label={stops[nextNumber - 1]!.label}
          onDone={() => session.leaveStop()}
          onNotYet={() => setStayingAt(nextNumber)}
        />
      )}
      {phase === 'at_stop' && !isAsking && (
        <Button
          variant="go"
          className="w-full"
          disabled={changeTrip.isPending}
          onClick={() => session.leaveStop()}
        >
          Mark done and continue
        </Button>
      )}
      {isChanging && fix && (
        <ChangeTrip
          position={fix.location}
          drive={{ tripId: trip.id, visitedPlaceIds: visited.map((stop) => stop.placeId), basedOn }}
          arriveBy={arriveBy}
          isSaving={changeTrip.isPending}
          saveError={changeTrip.error?.message}
          onAccept={accept}
          onClose={() => setChangingAt(undefined)}
        />
      )}
      {visited.length - 1 === changingAt && !isChanging && (
        <Notice tone={changeTrip.isError ? 'danger' : 'notice'}>
          {changeTrip.error?.message ?? 'You reached a stop before the change was made.'} Your trip
          has not changed.
        </Notice>
      )}
      {saving.isError && !hasArrived && (
        <Notice tone="danger">
          Your finished stop could not be saved. The drive goes on, and the next stop saves it too.
        </Notice>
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
          <Button variant="secondary" onClick={onStopSimulation}>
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

      {!isSimulated && visited.length === 0 && !isChanging && (
        <SimulateDrive
          start={plannedStart ?? (fix && { title: 'Your location', location: fix.location })}
          onSimulate={onSimulate}
        />
      )}
    </DriveLayout>
  );
}
