import type { TripDetail } from '@wayfinder/shared';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ActiveDrive } from '../components/drive/ActiveDrive';
import { DriveSetup } from '../components/drive/DriveSetup';
import type { Start } from '../components/location/StartPoint';
import { Button, ButtonLink } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import type { DriveStop } from '../driving/route-progress';
import { loadNextStop } from '../driving/saved-progress';
import { useTrip } from '../hooks/useTrips';

export function DrivePage() {
  const { tripId = '' } = useParams();
  const trip = useTrip(tripId);

  if (trip.data) return <DriveTrip key={tripId} trip={trip.data} />;
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 p-4 sm:p-6">
      {trip.isError ? (
        <>
          <Notice tone="danger">{trip.error.message}</Notice>
          <Button variant="secondary" onClick={() => trip.refetch()}>
            Try again
          </Button>
        </>
      ) : (
        <p className="text-muted">Loading trip…</p>
      )}
    </main>
  );
}

type Drive = { stops: DriveStop[]; nextNumber: number; simulatedStart?: Start };

function DriveTrip({ trip }: { trip: TripDetail }) {
  const { state } = useLocation() as { state?: { start?: Start } };
  const [drive, setDrive] = useState<Drive>();
  const stops = listStops(trip);

  // First, because arriving removes the stored places while the result is still on screen.
  if (drive) return <ActiveDrive trip={trip} {...drive} onStop={() => setDrive(undefined)} />;
  if (!stops) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 p-4 sm:p-6">
        <Notice>
          {trip.status === 'completed' || trip.status === 'cancelled'
            ? 'This trip has ended.'
            : 'This trip is more than a day old.'}{' '}
          Its exact places are no longer stored. Plan it again to drive it.
        </Notice>
        <ButtonLink to="/">Plan a trip</ButtonLink>
      </main>
    );
  }
  return (
    <DriveSetup
      trip={trip}
      stops={stops}
      plannedStart={state?.start}
      onDrive={() => setDrive({ stops, nextNumber: loadNextStop(trip.id) })}
      onSimulate={(simulatedStart) => setDrive({ stops, nextNumber: 1, simulatedStart })}
    />
  );
}

/** Returns nothing if any place is missing, because part of a trip would be misleading. */
function listStops(trip: TripDetail): DriveStop[] | undefined {
  const stops: DriveStop[] = [];
  for (const { kind, position, label, placeId, location, visitS } of trip.stops) {
    if (kind === 'origin') continue;
    if (!location || !placeId) return undefined;
    stops.push({ number: position, label, placeId, location, visitS });
  }
  return stops.length ? stops : undefined;
}
