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

type Drive = { stops: DriveStop[]; simulatedStart?: Start };

function DriveTrip({ trip }: { trip: TripDetail }) {
  const { state } = useLocation() as { state?: { start?: Start } };
  const [drive, setDrive] = useState<Drive>();
  const stops = listStops(trip);

  if (!stops) {
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 p-4 sm:p-6">
        <Notice>
          The exact places of this trip are no longer stored, because they may be kept for 30 days
          only. Plan it again to drive it.
        </Notice>
        <ButtonLink to="/">Plan a trip</ButtonLink>
      </main>
    );
  }
  if (drive) return <ActiveDrive trip={trip} {...drive} onStop={() => setDrive(undefined)} />;
  return (
    <DriveSetup
      trip={trip}
      stops={stops}
      plannedStart={state?.start}
      onDrive={() =>
        // Stops passed before a reload are left out.
        setDrive({ stops: stops.filter(({ number }) => number >= loadNextStop(trip.id)) })
      }
      onSimulate={(simulatedStart) => setDrive({ stops, simulatedStart })}
    />
  );
}

/** Returns nothing if any place is missing, because part of a trip would be misleading. */
function listStops(trip: TripDetail): DriveStop[] | undefined {
  const stops: DriveStop[] = [];
  for (const { kind, position, label, location, visitS } of trip.stops) {
    if (kind === 'origin') continue;
    if (!location) return undefined;
    stops.push({ number: position, label, location, visitS });
  }
  return stops.length ? stops : undefined;
}
