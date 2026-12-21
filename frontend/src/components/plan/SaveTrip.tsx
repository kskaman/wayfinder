import type { PlanOption, SaveTripRequest } from '@wayfinder/shared';
import { Navigation } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useSaveTrip } from '../../hooks/useTrips';
import { describeAcceptance } from '../../utils/plan-text';
import type { Start } from '../location/StartPoint';
import { Button, ButtonLink } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { AcceptUnconfirmed } from './AcceptUnconfirmed';

type SaveTripProps = {
  request: SaveTripRequest;
  start?: Start;
  /** The route on screen. It is not saved with the trip. */
  planned: PlanOption;
  /** True when the user picked other roads than the best ones. */
  keepToRoute: boolean;
  disabled: boolean;
};

/** Handed to the drive page. It stays with that page when it is reloaded. */
export type DriveLinkState = {
  start?: Start;
  planned?: PlanOption;
  keepToRoute?: boolean;
};

/** Stays in view below a long plan. */
const BAR = 'sticky bottom-0 -mx-1 space-y-3 bg-panel px-1 py-3';

/** Nothing is stored until one of these is pressed. Starting a trip saves it first. */
export function SaveTrip(props: SaveTripProps) {
  const { start, planned, keepToRoute, disabled } = props;
  const state: DriveLinkState = { start, planned, keepToRoute };
  const save = useSaveTrip();
  const navigate = useNavigate();
  const [accepted, setAccepted] = useState(false);
  const toAccept = describeAcceptance(planned.itinerary);
  const isBlocked = disabled || save.isPending || (toAccept !== undefined && !accepted);
  const request = {
    ...props.request,
    // A start from the phone's position has no name. The server looks up its address.
    ...(start?.place && { startLabel: start.title.slice(0, 200) }),
    ...(toAccept && { acceptsUnconfirmed: accepted }),
  };

  const startNow = () =>
    save.mutate(request, {
      onSuccess: ({ id }) => void navigate(`/trips/${id}/drive`, { state }),
    });

  if (save.isSuccess) {
    return (
      <div className={BAR}>
        <Notice tone="success">
          Trip saved.{' '}
          <Link to="/history" className="font-semibold underline underline-offset-4">
            See your trips
          </Link>
        </Notice>
        <ButtonLink
          variant="go"
          className="w-full"
          to={`/trips/${save.data.id}/drive`}
          state={state}
        >
          Start trip
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className={BAR}>
      {toAccept && (
        <AcceptUnconfirmed text={toAccept} accepted={accepted} onChange={setAccepted} />
      )}
      <div className="flex gap-2 *:flex-1">
        <Button variant="secondary" disabled={isBlocked} onClick={() => save.mutate(request)}>
          {save.isPending ? 'Saving…' : 'Save for later'}
        </Button>
        <Button variant="go" disabled={isBlocked} onClick={startNow}>
          <Navigation aria-hidden="true" />
          Start trip now
        </Button>
      </div>
      {save.isError && <Notice tone="danger">{save.error.message}</Notice>}
    </div>
  );
}
