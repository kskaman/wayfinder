import type { PlanOption, TripDetail } from '@wayfinder/shared';
import { useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ActiveDrive } from '../components/drive/ActiveDrive';
import { DriveSetup } from '../components/drive/DriveSetup';
import { MapLayout } from '../components/layout/MapLayout';
import { TripBar } from '../components/layout/TopBar';
import type { MapContent } from '../components/map/map-config';
import type { Start } from '../components/location/StartPoint';
import type { DriveLinkState } from '../components/plan/SaveTrip';
import { Button, ButtonLink } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import type { DriveStop } from '../driving/route-progress';
import { useTrip } from '../hooks/useTrips';

const NO_MAP_CONTENT: MapContent = { points: [] };

export function DrivePage() {
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);

  const { stops } = trip.data ?? {};
  return (
    <>
      <TripBar from={stops?.[0]?.label} to={stops?.at(-1)?.label} />
      {trip.data ? (
        <DriveTrip key={tripId} trip={trip.data} />
      ) : (
        <MapLayout>
          {trip.isError ? (
            <>
              <Notice tone="danger">{trip.error.message}</Notice>
              <Button onClick={() => trip.refetch()}>Try again</Button>
            </>
          ) : (
            <p className="text-muted">Loading trip…</p>
          )}
        </MapLayout>
      )}
    </>
  );
}

type Drive = {
  stops: DriveStop[];
  nextNumber: number;
  simulatedStart?: Start;
};

function DriveTrip({ trip }: { trip: TripDetail }) {
  const { state } = useLocation() as { state: DriveLinkState | null };
  const [drive, setDrive] = useState<Drive>();
  // Kept while the stops are the same, so the map does not move when only the status changes.
  const stops = useMemo(() => listStops(trip.stops), [trip.stops]);
  const nextNumber = trip.stops.filter((stop) => stop.done).length + 1;

  const plannedRoute = stops && findPlannedRoute(stops, state?.planned);

  // First, because arriving removes the stored places while the result is still on screen.
  if (drive) {
    return (
      <ActiveDrive
        trip={trip}
        {...drive}
        plannedRoute={plannedRoute}
        keepToRoute={state?.keepToRoute ?? false}
        onStop={() => setDrive(undefined)}
      />
    );
  }
  if (!stops) {
    return (
      <MapLayout map={NO_MAP_CONTENT}>
        <Notice>
          {trip.status === 'completed' || trip.status === 'cancelled'
            ? 'This trip has ended.'
            : 'This trip is more than a day old.'}{' '}
          Its exact places are no longer stored. Plan it again to drive it.
        </Notice>
        <ButtonLink to="/">Plan a trip</ButtonLink>
      </MapLayout>
    );
  }
  return (
    <DriveSetup
      trip={trip}
      stops={stops}
      nextNumber={nextNumber}
      plannedRoute={plannedRoute}
      plannedStart={state?.start}
      onDrive={() => setDrive({ stops, nextNumber })}
      onSimulate={(simulatedStart) => setDrive({ stops, nextNumber, simulatedStart })}
    />
  );
}

/** The route shown with the plan, unless the trip was changed on the road since then. */
function findPlannedRoute(stops: DriveStop[], planned?: PlanOption) {
  const placeIds = planned?.itinerary.stops.map(({ place }) => place.placeId).join();
  return placeIds === stops.map(({ placeId }) => placeId).join() ? planned?.route : undefined;
}

/** Returns nothing if any place is missing, because part of a trip would be misleading. */
function listStops(tripStops: TripDetail['stops']): DriveStop[] | undefined {
  const stops: DriveStop[] = [];
  for (const { kind, position, label, placeId, location, visitS } of tripStops) {
    if (kind === 'origin') continue;
    if (!location || !placeId) return undefined;
    stops.push({ number: position, label, placeId, location, visitS });
  }
  return stops.length ? stops : undefined;
}
