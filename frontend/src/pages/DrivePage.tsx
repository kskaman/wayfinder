import type { PlanOption, Route, TripDetail } from '@wayfinder/shared';
import { useState } from 'react';
import { useLocation, useParams } from 'react-router';
import { ActiveDrive } from '../components/drive/ActiveDrive';
import { DriveSetup } from '../components/drive/DriveSetup';
import { TripBar } from '../components/layout/TopBar';
import type { Start } from '../components/location/StartPoint';
import type { DriveLinkState } from '../components/plan/SaveTrip';
import { Button, ButtonLink } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import type { DriveStop } from '../driving/route-progress';
import { useTrip } from '../hooks/useTrips';

const MESSAGE_PAGE = 'mx-auto max-w-2xl space-y-4 px-5 pt-24 pb-8';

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
        <main className={MESSAGE_PAGE}>
          {trip.isError ? (
            <>
              <Notice tone="danger">{trip.error.message}</Notice>
              <Button onClick={() => trip.refetch()}>Try again</Button>
            </>
          ) : (
            <p className="text-muted">Loading trip…</p>
          )}
        </main>
      )}
    </>
  );
}

type Drive = {
  stops: DriveStop[];
  nextNumber: number;
  simulatedStart?: Start;
  chosenRoute?: Route;
};

function DriveTrip({ trip }: { trip: TripDetail }) {
  const { state } = useLocation() as { state: DriveLinkState | null };
  const [drive, setDrive] = useState<Drive>();
  const stops = listStops(trip);
  const nextNumber = trip.stops.filter((stop) => stop.done).length + 1;

  const chosenRoute = stops && findChosenRoute(stops, state?.chosen);

  // First, because arriving removes the stored places while the result is still on screen.
  if (drive) return <ActiveDrive trip={trip} {...drive} onStop={() => setDrive(undefined)} />;
  if (!stops) {
    return (
      <main className={MESSAGE_PAGE}>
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
      nextNumber={nextNumber}
      chosenRoute={chosenRoute}
      plannedStart={state?.start}
      onDrive={() => setDrive({ stops, nextNumber, chosenRoute })}
      onSimulate={(simulatedStart) => setDrive({ stops, nextNumber, simulatedStart, chosenRoute })}
    />
  );
}

/** The roads picked with the plan, unless the trip was changed on the road since then. */
function findChosenRoute(stops: DriveStop[], chosen?: PlanOption) {
  const planned = chosen?.itinerary.stops.map(({ place }) => place.placeId).join();
  return planned === stops.map(({ placeId }) => placeId).join() ? chosen?.route : undefined;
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
