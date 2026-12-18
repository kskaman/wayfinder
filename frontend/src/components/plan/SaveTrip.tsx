import type { SaveTripRequest } from '@wayfinder/shared';
import { Link } from 'react-router';
import { useSaveTrip } from '../../hooks/useTrips';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

type SaveTripProps = { request: SaveTripRequest; disabled: boolean };

/** Nothing is stored until this is pressed. */
export function SaveTrip({ request, disabled }: SaveTripProps) {
  const save = useSaveTrip();

  if (save.isSuccess) {
    return (
      <Notice tone="success">
        Trip saved.{' '}
        <Link to="/history" className="font-semibold underline underline-offset-4">
          See your trips
        </Link>
      </Notice>
    );
  }
  return (
    <div className="space-y-3">
      <Button
        className="w-full"
        disabled={disabled || save.isPending}
        onClick={() => save.mutate(request)}
      >
        {save.isPending ? 'Saving…' : 'Confirm and save trip'}
      </Button>
      {save.isError && <Notice tone="danger">{save.error.message}</Notice>}
    </div>
  );
}
