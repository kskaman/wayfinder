import type { Trip, TripStatus } from '@wayfinder/shared';
import type { ComponentProps } from 'react';
import { useShowOnMap } from '../components/map/MapStage';
import { Button, ButtonLink } from '../components/ui/Button';
import { Chip } from '../components/ui/Chip';
import { ConfirmButton } from '../components/ui/ConfirmButton';
import { Notice } from '../components/ui/Notice';
import { useDeleteAllTrips, useDeleteTrip, useTrips } from '../hooks/useTrips';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const STATUS: Record<TripStatus, { text: string; tone: ComponentProps<typeof Chip>['tone'] }> = {
  confirmed: { text: 'Saved', tone: 'neutral' },
  active: { text: 'In progress', tone: 'accent' },
  completed: { text: 'Completed', tone: 'good' },
  cancelled: { text: 'Ended early', tone: 'neutral' },
};

const describeTrip = (trip: Trip) => trip.stops.map((stop) => stop.label).join(' → ');

export function HistoryPage() {
  useShowOnMap(null);
  const trips = useTrips();
  const deleteTrip = useDeleteTrip();
  const deleteAll = useDeleteAllTrips();
  const deleteError = deleteTrip.error ?? deleteAll.error;
  const isDeleting = deleteTrip.isPending || deleteAll.isPending;

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-5 pt-24 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Trip history</h1>
        {trips.data && trips.data.trips.length > 0 && (
          <ConfirmButton
            label="Delete all trips"
            confirmLabel="Delete all"
            disabled={isDeleting}
            onConfirm={() => deleteAll.mutate()}
          />
        )}
      </div>

      {deleteError && <Notice tone="danger">{deleteError.message}</Notice>}

      {trips.isPending && <p className="text-muted">Loading trips…</p>}

      {trips.isError && (
        <div className="space-y-3">
          <Notice tone="danger">{trips.error.message}</Notice>
          <Button variant="secondary" onClick={() => trips.refetch()}>
            Try again
          </Button>
        </div>
      )}

      {trips.data?.trips.length === 0 && (
        <div className="space-y-5 rounded-sheet bg-panel p-6">
          <p className="text-muted">No saved trips. Trips you save will be listed here.</p>
          <ButtonLink to="/">Plan a trip</ButtonLink>
        </div>
      )}

      <ul className="space-y-3">
        {trips.data?.trips.map((trip) => (
          <li key={trip.id} className="space-y-4 rounded-sheet bg-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-lg font-semibold tracking-tight">{describeTrip(trip)}</p>
                <p className="text-sm text-muted">
                  Planned {dateFormat.format(new Date(trip.createdAt))}
                </p>
              </div>
              <div className="shrink-0">
                <Chip tone={STATUS[trip.status].tone}>{STATUS[trip.status].text}</Chip>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {(trip.status === 'confirmed' || trip.status === 'active') && (
                <ButtonLink
                  to={`/trips/${trip.id}/drive`}
                  aria-label={`Drive trip: ${describeTrip(trip)}`}
                >
                  {trip.status === 'active' ? 'Continue trip' : 'Start trip'}
                </ButtonLink>
              )}
              <ConfirmButton
                label="Delete"
                confirmLabel="Delete trip"
                accessibleLabel={`Delete trip: ${describeTrip(trip)}`}
                disabled={isDeleting}
                onConfirm={() => deleteTrip.mutate(trip.id)}
              />
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
