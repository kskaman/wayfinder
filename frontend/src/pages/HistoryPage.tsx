import type { Trip, TripStatus } from '@wayfinder/shared';
import { Button, ButtonLink } from '../components/ui/Button';
import { ConfirmButton } from '../components/ui/ConfirmButton';
import { Notice } from '../components/ui/Notice';
import { useDeleteAllTrips, useDeleteTrip, useTrips } from '../hooks/useTrips';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const STATUS_TEXT: Record<TripStatus, string> = {
  draft: 'Draft',
  confirmed: 'Saved',
  active: 'In progress',
  completed: 'Completed',
  cancelled: 'Ended early',
};

const describeTrip = (trip: Trip) =>
  trip.stops.map((stop) => stop.label).join(' → ') || 'Trip without stops';

export function HistoryPage() {
  const trips = useTrips();
  const deleteTrip = useDeleteTrip();
  const deleteAll = useDeleteAllTrips();
  const deleteError = deleteTrip.error ?? deleteAll.error;
  const isDeleting = deleteTrip.isPending || deleteAll.isPending;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 space-y-5 p-4 sm:p-6 lg:min-h-0 lg:overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Trip history</h1>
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
        <p className="text-muted">No saved trips. Trips you save will be listed here.</p>
      )}

      <ul className="space-y-3">
        {trips.data?.trips.map((trip) => (
          <li
            key={trip.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-panel p-4"
          >
            <div className="min-w-0">
              <p className="font-semibold">{describeTrip(trip)}</p>
              <p className="text-sm text-muted">
                {STATUS_TEXT[trip.status]}, planned {dateFormat.format(new Date(trip.createdAt))}
              </p>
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
