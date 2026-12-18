import type { SaveTripRequest } from '@wayfinder/shared';
import { Link } from 'react-router';
import { useSaveTrip } from '../../hooks/useTrips';
import type { Start } from '../location/StartPoint';
import { Button, ButtonLink } from '../ui/Button';
import { Notice } from '../ui/Notice';

type SaveTripProps = { request: SaveTripRequest; start?: Start; disabled: boolean };

/** Nothing is stored until this is pressed. */
export function SaveTrip({ request, start, disabled }: SaveTripProps) {
  const save = useSaveTrip();

  if (save.isSuccess) {
    return (
      <div className="space-y-3">
        <Notice tone="success">
          Trip saved.{' '}
          <Link to="/history" className="font-semibold underline underline-offset-4">
            See your trips
          </Link>
        </Notice>
        <ButtonLink className="w-full" to={`/trips/${save.data.id}/drive`} state={{ start }}>
          Start trip
        </ButtonLink>
      </div>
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
