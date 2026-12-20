import type { Coordinates, DriveContext, PlanOption, SaveTripRequest } from '@wayfinder/shared';
import { useState } from 'react';
import { usePlanner, type PlannerInput } from '../../hooks/usePlanner';
import { ApiRequestError } from '../../services/api-client';
import { describeAcceptance, describeDeadlineChange } from '../../utils/plan-text';
import { SourceLabel } from '../places/SourceLabel';
import { AcceptUnconfirmed } from '../plan/AcceptUnconfirmed';
import { CompromisePicker } from '../plan/CompromisePicker';
import { ItineraryCard } from '../plan/ItineraryCard';
import { QuestionCard } from '../plan/QuestionCard';
import { RequestForm } from '../plan/RequestForm';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

export type AcceptedChange = {
  request: SaveTripRequest;
  option: PlanOption;
  arriveBy: string | null;
};

type ChangeTripProps = {
  position: Coordinates;
  drive: DriveContext;
  /** The deadline the driver has now. */
  arriveBy: string | null;
  isSaving: boolean;
  saveError?: string;
  onAccept: (change: AcceptedChange) => void;
  onClose: () => void;
};

/** Plans a change to what is left of the trip. Nothing changes until it is accepted. */
export function ChangeTrip(props: ChangeTripProps) {
  const { position, drive, arriveBy, isSaving, saveError, onAccept, onClose } = props;
  const [text, setText] = useState('');
  const [selected, setSelected] = useState(0);
  const { response, request, progress } = usePlanner(drive);

  const trip = response && response.outcome !== 'question' ? response : undefined;
  const option = trip?.options[selected];
  /** Any other plan has to be accepted again, because it can use other places. */
  const [acceptedPlan, setAcceptedPlan] = useState<string>();
  const accepted = acceptedPlan !== undefined && acceptedPlan === option?.planId;
  const toAccept = option && describeAcceptance(option.itinerary);
  const [acceptedDeadline, setAcceptedDeadline] = useState<string>();
  const deadlineAccepted = acceptedDeadline !== undefined && acceptedDeadline === option?.planId;
  const deadlineToAccept = trip && describeDeadlineChange(arriveBy, trip.arriveBy);
  const { error } = request;
  const aiIsDown = error instanceof ApiRequestError && error.code === 'AI_UNAVAILABLE';

  const send = (input: PlannerInput) =>
    request.mutate(
      { ...input, start: position },
      {
        onSuccess: () => {
          setText('');
          setSelected(0);
        },
      },
    );

  return (
    <section aria-label="Change this trip" className="space-y-5 border-y border-line py-6">
      {response?.outcome === 'question' && (
        <QuestionCard
          response={response}
          disabled={request.isPending}
          onChoose={(chosenPlaceId) => send({ chosenPlaceId })}
        />
      )}

      {trip && option && (
        <>
          {trip.outcome === 'conflict' && (
            <CompromisePicker options={trip.options} selected={selected} onSelect={setSelected} />
          )}
          <ItineraryCard
            option={option}
            departAt={trip.departAt}
            cannotVerify={trip.cannotVerify}
            showBroken={trip.outcome === 'planned'}
          />
          <SourceLabel source={trip.source} />
          {toAccept && (
            <AcceptUnconfirmed
              text={toAccept}
              accepted={accepted}
              onChange={(isAccepted) => setAcceptedPlan(isAccepted ? option.planId : undefined)}
            />
          )}
          {deadlineToAccept && (
            <AcceptUnconfirmed
              text={deadlineToAccept}
              accepted={deadlineAccepted}
              onChange={(isAccepted) =>
                setAcceptedDeadline(isAccepted ? option.planId : undefined)
              }
            />
          )}
          <Button
            variant="go"
            className="w-full"
            disabled={
              request.isPending ||
              isSaving ||
              (toAccept !== undefined && !accepted) ||
              (deadlineToAccept !== undefined && !deadlineAccepted)
            }
            onClick={() =>
              onAccept({
                request: {
                  conversationId: trip.conversationId,
                  planId: option.planId,
                  ...(toAccept && { acceptsUnconfirmed: accepted }),
                  ...(deadlineToAccept && { acceptsNewDeadline: deadlineAccepted }),
                },
                option,
                arriveBy: trip.arriveBy,
              })
            }
          >
            {isSaving ? 'Changing…' : 'Use this trip'}
          </Button>
          {saveError && <Notice tone="danger">{saveError}</Notice>}
        </>
      )}

      <RequestForm
        label={response?.outcome === 'question' ? 'Your answer' : 'What should change?'}
        placeholder={response ? '' : 'Add a pharmacy, but keep my arrival deadline'}
        submitLabel={response?.outcome === 'question' ? 'Send answer' : 'Plan the change'}
        text={text}
        onTextChange={setText}
        isPending={request.isPending}
        progress={progress}
        onSubmit={() => send({ message: text.trim() })}
      />
      {!response && <p className="text-sm text-muted">Please stop somewhere safe before typing.</p>}
      {error && (
        <Notice tone="danger">
          {aiIsDown ? 'The assistant is unavailable right now.' : error.message} Your trip has not
          changed.
        </Notice>
      )}
      <Button variant="link" onClick={onClose}>
        Keep the trip as it is
      </Button>
    </section>
  );
}
