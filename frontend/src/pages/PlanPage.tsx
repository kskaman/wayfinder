import type { DataSource, Place, PlanOption } from '@wayfinder/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StartPoint, type Start } from '../components/location/StartPoint';
import type { MapPoint } from '../components/map/map-config';
import { MapView } from '../components/map/MapView';
import { SourceLabel } from '../components/places/SourceLabel';
import { CompromisePicker } from '../components/plan/CompromisePicker';
import { ItineraryCard } from '../components/plan/ItineraryCard';
import { ManualPlanner } from '../components/plan/ManualPlanner';
import { QuestionCard } from '../components/plan/QuestionCard';
import { RequestForm } from '../components/plan/RequestForm';
import { SaveTrip } from '../components/plan/SaveTrip';
import { Button } from '../components/ui/Button';
import { Notice } from '../components/ui/Notice';
import { useGeolocation } from '../hooks/useGeolocation';
import { usePlanner, type PlannerInput } from '../hooks/usePlanner';
import { ApiRequestError } from '../services/api-client';
import { explainChoice } from '../utils/plan-text';

const FORM_TEXT = {
  new: {
    label: 'Where are you going?',
    placeholder: 'Take me to the Avalon Mall, stop for gas, and get me there before 4:30 pm',
    submitLabel: 'Plan trip',
  },
  answer: { label: 'Your answer', placeholder: '', submitLabel: 'Send answer' },
  change: {
    label: 'Change this trip',
    placeholder: 'Add a pharmacy after the gas station',
    submitLabel: 'Change trip',
  },
};

export function PlanPage() {
  const geolocation = useGeolocation();
  const [startPlace, setStartPlace] = useState<{ place: Place; source: DataSource }>();
  const [text, setText] = useState('');
  const [choosingByHand, setChoosingByHand] = useState(false);
  const [selected, setSelected] = useState(0);
  const { response, request, reset } = usePlanner();

  const located = geolocation.state;
  const start = useMemo((): Start | undefined => {
    if (startPlace) {
      const { place, source } = startPlace;
      return { title: place.name, location: place.location, place, source };
    }
    if (located.status !== 'located') return undefined;
    return { title: 'Your location', location: located.coordinates };
  }, [startPlace, located]);

  const trip = response && response.outcome !== 'question' ? response : undefined;
  const option = trip?.options[selected];
  const points = useMemo(() => listPoints(start, option), [start, option]);

  // The form is below the answer, so a new answer would otherwise appear out of sight.
  const answerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (response) answerRef.current?.scrollIntoView({ block: 'start' });
  }, [response]);

  const { error } = request;
  const aiIsDown = error instanceof ApiRequestError && error.code === 'AI_UNAVAILABLE';
  const showManual = !trip && (choosingByHand || aiIsDown);
  const form = FORM_TEXT[trip ? 'change' : response ? 'answer' : 'new'];

  const send = (input: PlannerInput) => {
    if (!start) return;
    request.mutate(
      { ...input, start: start.location },
      {
        // After a failure the text stays, so nobody has to type it again.
        onSuccess: () => {
          setText('');
          setSelected(0);
        },
      },
    );
  };
  const startOver = () => {
    reset();
    setSelected(0);
    setChoosingByHand(false);
  };

  return (
    <main className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
      <div className="space-y-6 bg-panel p-4 sm:p-6 lg:w-105 lg:shrink-0 lg:overflow-y-auto">
        <h1 className="text-2xl font-bold">Plan a trip</h1>

        <section aria-labelledby="start-heading" className="space-y-3">
          <h2 id="start-heading" className="font-bold">
            Start
          </h2>
          <StartPoint
            start={start}
            geolocation={geolocation}
            onSelectPlace={(place, source) => setStartPlace({ place, source })}
            onClear={() => {
              // Any plan on screen began somewhere else.
              startOver();
              setStartPlace(undefined);
              geolocation.reset();
            }}
          />
        </section>

        {response?.outcome === 'question' && (
          <div ref={answerRef} className="scroll-mt-4">
            <QuestionCard
              response={response}
              disabled={request.isPending}
              onChoose={(chosenPlaceId) => send({ chosenPlaceId })}
            />
          </div>
        )}

        {trip && option && (
          <div ref={answerRef} className="space-y-4 border-t border-line pt-6">
            {trip.outcome === 'conflict' && (
              <CompromisePicker
                options={trip.options}
                selected={selected}
                onSelect={setSelected}
              />
            )}
            <ItineraryCard
              option={option}
              departAt={trip.departAt}
              cannotVerify={trip.cannotVerify}
              // In a conflict, the choice above already says what is given up.
              showBroken={trip.outcome === 'planned'}
            />
            {trip.outcome === 'planned' && (
              <p className="text-sm text-muted">{explainChoice(trip)}</p>
            )}
            <SourceLabel source={trip.source} />
            <SaveTrip
              key={option.planId}
              disabled={request.isPending}
              start={start}
              request={{ conversationId: trip.conversationId, planId: option.planId }}
            />
          </div>
        )}

        <div className="space-y-4 border-t border-line pt-6">
          <RequestForm
            {...form}
            text={text}
            onTextChange={setText}
            isPending={request.isPending}
            blockedReason={start ? undefined : 'Choose a start first.'}
            onSubmit={() => send({ message: text.trim() })}
          />
          {error && <Notice tone="danger">{error.message}</Notice>}

          {showManual && (
            <ManualPlanner
              start={start?.location}
              isPending={request.isPending}
              onPlan={(places) => send({ places })}
            />
          )}
          <div className="flex flex-wrap gap-x-6">
            {!trip && !showManual && (
              <Button variant="link" onClick={() => setChoosingByHand(true)}>
                Choose the places yourself
              </Button>
            )}
            {response && (
              <Button variant="link" onClick={startOver}>
                Start over
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="order-first h-64 lg:order-last lg:h-auto lg:flex-1">
        <MapView points={points} path={option?.route.path} />
      </div>
    </main>
  );
}

function listPoints(start?: Start, option?: PlanOption): MapPoint[] {
  const points: MapPoint[] = [];
  if (start) {
    points.push({ id: 'start', kind: 'start', title: start.title, location: start.location });
  }
  const stops = option?.itinerary.stops ?? [];
  stops.forEach(({ place }, i) =>
    points.push({
      id: `${i}:${place.placeId}`,
      kind: i === stops.length - 1 ? 'destination' : 'stop',
      number: i + 1,
      title: place.name,
      location: place.location,
    }),
  );
  return points;
}
