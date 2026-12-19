import type { DataSource, Place, Route, TripDetail } from '@wayfinder/shared';
import { useMemo, useState } from 'react';
import { SIMULATED_SPEED } from '../../driving/position-sources';
import type { DriveStop } from '../../driving/route-progress';
import { useGeolocation } from '../../hooks/useGeolocation';
import { useUpdateTrip } from '../../hooks/useTrips';
import { StartPoint, type Start } from '../location/StartPoint';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { DriveLayout } from './DriveLayout';
import { StopList } from './StopList';

type DriveSetupProps = {
  trip: TripDetail;
  stops: DriveStop[];
  /** The first stop that is not done yet. */
  nextNumber: number;
  /** The route shown with the plan. */
  plannedRoute?: Route;
  plannedStart?: Start;
  onDrive: () => void;
  onSimulate: (start: Start) => void;
};

export function DriveSetup(props: DriveSetupProps) {
  const { trip, stops, nextNumber, plannedRoute, plannedStart, onDrive, onSimulate } = props;
  const updateTrip = useUpdateTrip();
  const geolocation = useGeolocation();
  const [chosen, setChosen] = useState<Start | undefined>(plannedStart);
  const located = geolocation.state;
  const start = useMemo(
    () =>
      chosen ??
      (located.status === 'located'
        ? {
            title: 'Your location',
            location: located.coordinates,
            accuracyM: located.accuracyM,
          }
        : undefined),
    [chosen, located],
  );

  return (
    <DriveLayout stops={stops} route={plannedRoute} start={start}>
      <h1 className="text-3xl font-semibold">Drive this trip</h1>
      <StopList stops={stops} nextNumber={nextNumber} />

      <div className="space-y-3">
        <Button
          variant="go"
          className="w-full"
          disabled={updateTrip.isPending}
          onClick={() =>
            updateTrip.mutate({ tripId: trip.id, status: 'active' }, { onSuccess: onDrive })
          }
        >
          {trip.status === 'active' ? 'Continue driving' : 'Start driving'}
        </Button>
        <p className="text-sm text-muted">
          Uses your location while this page is open. Your position is sent only to find a route,
          and is never stored.
        </p>
        {updateTrip.isError && <Notice tone="danger">{updateTrip.error.message}</Notice>}
      </div>

      <section aria-labelledby="simulate-heading" className="space-y-3 border-t border-line pt-6">
        <h2 id="simulate-heading" className="text-lg font-semibold">
          Try it without driving
        </h2>
        <p className="text-sm text-muted">
          A simulated car drives the real route at {SIMULATED_SPEED} times normal speed. Your saved
          trip does not change.
        </p>
        <StartPoint
          start={start}
          geolocation={geolocation}
          onSelectPlace={(place: Place, source: DataSource) =>
            setChosen({ title: place.name, location: place.location, place, source })
          }
          onClear={() => {
            setChosen(undefined);
            geolocation.reset();
          }}
        />
        {start && (
          <Button variant="secondary" className="w-full" onClick={() => onSimulate(start)}>
            Start simulated drive
          </Button>
        )}
      </section>
    </DriveLayout>
  );
}
