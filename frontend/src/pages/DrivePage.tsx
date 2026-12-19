import type { PlanOption, TripDetail } from '@wayfinder/shared';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ActiveDrive } from '../components/drive/ActiveDrive';
import { MapLayout } from '../components/layout/MapLayout';
import { TripBar } from '../components/layout/TopBar';
import type { MapContent } from '../components/map/map-config';
import type { Start } from '../components/location/StartPoint';
import type { DriveLinkState } from '../components/plan/SaveTrip';
import { Button, ButtonLink } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import type { DriveStop } from '../driving/route-progress';
import { useTrip, useUpdateTrip } from '../hooks/useTrips';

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

type Drive = { stops: DriveStop[]; nextNumber: number; simulatedStart?: Start };

/** Opening a trip is starting it, so the drive begins at once. */
function DriveTrip({ trip }: { trip: TripDetail }) {
  const { state } = useLocation() as { state: DriveLinkState | null };
  const { mutate: updateTrip, ...starting } = useUpdateTrip();

  const begin = (): Drive | undefined => {
    const stops = listStops(trip.stops);
    return stops && { stops, nextNumber: trip.stops.filter((stop) => stop.done).length + 1 };
  };
  // Kept, because arriving removes the stored places while the result is still on screen.
  const [drive, setDrive] = useState(begin);

  const isNew = drive !== undefined && trip.status === 'confirmed';
  useEffect(() => {
    if (isNew) updateTrip({ tripId: trip.id, status: 'active' });
  }, [isNew, updateTrip, trip.id]);

  if (!drive) {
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
  if (starting.isError) {
    return (
      <MapLayout>
        <Notice tone="danger">{starting.error.message}</Notice>
        <Button onClick={() => updateTrip({ tripId: trip.id, status: 'active' })}>Try again</Button>
      </MapLayout>
    );
  }
  return (
    <ActiveDrive
      // A simulated drive and the real one have nothing in common but the trip.
      key={drive.simulatedStart ? 'simulated' : 'real'}
      trip={trip}
      {...drive}
      plannedStart={state?.start}
      plannedRoute={findPlannedRoute(drive.stops, state?.planned)}
      keepToRoute={state?.keepToRoute ?? false}
      onSimulate={(simulatedStart) => setDrive({ ...(begin() ?? drive), simulatedStart })}
      onStopSimulation={() => setDrive(begin() ?? { ...drive, simulatedStart: undefined })}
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
