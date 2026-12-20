import type { DataSource, Place, PlanOption } from '@wayfinder/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StartPoint, type Start } from '../components/location/StartPoint';
import { MapLayout } from '../components/layout/MapLayout';
import type { MapPoint } from '../components/map/map-config';
import { SourceLabel } from '../components/places/SourceLabel';
import { CompromisePicker } from '../components/plan/CompromisePicker';
import { ItineraryCard } from '../components/plan/ItineraryCard';
import { ManualPlanner } from '../components/plan/ManualPlanner';
import { QuestionCard } from '../components/plan/QuestionCard';
import { RequestForm } from '../components/plan/RequestForm';
import { RoutePicker } from '../components/plan/RoutePicker';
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
  const { locate, position } = geolocation;
  const [startPlace, setStartPlace] = useState<{ place: Place; source: DataSource }>();
  const [text, setText] = useState('');
  const [choosingByHand, setChoosingByHand] = useState(false);
  const [selected, setSelected] = useState(0);
  const { response, request, progress, reset } = usePlanner();

  // So the map opens with a pin where the user is, and the trip starts there unless they change it.
  useEffect(() => locate(), [locate]);

  const located = geolocation.state;
  const start = useMemo((): Start | undefined => {
    if (startPlace) {
      const { place, source } = startPlace;
      return { title: place.name, location: place.location, place, source };
    }
    if (located.status !== 'located') return undefined;
    return { title: 'Your location', location: located.coordinates, accuracyM: located.accuracyM };
  }, [startPlace, located]);

  const trip = response && response.outcome !== 'question' ? response : undefined;
  const option = trip?.options[selected];
  /** Where the plan on screen starts. The user can name another place, such as the airport. */
  const tripStart = useMemo((): Start | undefined => {
    if (!trip?.startPlace) return start;
    const place = trip.startPlace;
    return { title: place.name, location: place.location, place, source: trip.source };
  }, [trip, start]);
  const points = useMemo(() => listPoints(tripStart, option), [tripStart, option]);
  const otherRoutes = useMemo(() => {
    if (trip?.outcome !== 'planned') return undefined;
    return trip.options
      .map(({ route }, id) => ({ id, path: route.path, durationS: route.durationS }))
      .filter(({ id }) => id !== selected);
  }, [trip, selected]);
  const map = useMemo(
    () => ({ points, me: position, route: option?.route, otherRoutes, onSelectRoute: setSelected }),
    [points, position, option, otherRoutes],
  );

  // The answer is at the top, above the form. The large margin stops the scroll at the very top,
  // where the map can be seen too.
  const answerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (response) answerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [response]);

  const { error } = request;
  const aiIsDown = error instanceof ApiRequestError && error.code === 'AI_UNAVAILABLE';
  const showManual = !trip && (choosingByHand || aiIsDown);
  const missingStart =
    located.status === 'locating' ? 'Waiting for your location.' : 'Choose a start first.';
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
    <MapLayout map={map}>
      <h1 className={response ? 'sr-only' : 'text-3xl font-semibold'}>Plan a trip</h1>

      {response?.outcome === 'question' && (
        <div ref={answerRef} className="scroll-mt-[100svh]">
          <QuestionCard
            response={response}
            disabled={request.isPending}
            onChoose={(chosenPlaceId) => send({ chosenPlaceId })}
          />
        </div>
      )}

      {trip && option && (
        <div ref={answerRef} className="scroll-mt-[100svh] space-y-5">
          {trip.outcome === 'conflict' && (
            <CompromisePicker options={trip.options} selected={selected} onSelect={setSelected} />
          )}
          {trip.outcome === 'planned' && trip.options.length > 1 && (
            <RoutePicker options={trip.options} selected={selected} onSelect={setSelected} />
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
            // Another road is still the same trip, so it must not be saved twice.
            key={trip.outcome === 'planned' ? trip.options[0].planId : option.planId}
            disabled={request.isPending}
            start={tripStart}
            planned={option}
            keepToRoute={trip.outcome === 'planned' && selected > 0}
            request={{ conversationId: trip.conversationId, planId: option.planId }}
          />
        </div>
      )}

      <section
        aria-labelledby="start-heading"
        className={`space-y-3 ${response ? 'border-t border-line pt-6' : ''}`}
      >
        <h2 id="start-heading" className="text-sm font-semibold">
          Start
        </h2>
        <StartPoint
          start={tripStart}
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

      <div className="space-y-4 border-t border-line pt-6">
        <RequestForm
          {...form}
          text={text}
          onTextChange={setText}
          isPending={request.isPending}
          progress={progress}
          blockedReason={start ? undefined : missingStart}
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
    </MapLayout>
  );
}

function listPoints(start?: Start, option?: PlanOption): MapPoint[] {
  const points: MapPoint[] = [];
  // The user's own location has its own mark.
  if (start?.place) {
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
