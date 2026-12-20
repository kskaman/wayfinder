import {
  MAX_STOPS,
  type Coordinates,
  type ManualPlanRequest,
  type Place,
} from '@wayfinder/shared';
import { useState } from 'react';
import { PlaceSearch } from '../places/PlaceSearch';
import { SelectedPlace } from '../places/SelectedPlace';
import { Button } from '../ui/Button';

type ChosenPlace = { label: string; place: Place };

type ManualPlannerProps = {
  start?: Coordinates;
  isPending: boolean;
  onPlan: (places: Omit<ManualPlanRequest, 'start'>) => void;
};

/** Address entry without the AI. It leads to the same plan, checks and confirmation. */
export function ManualPlanner({ start, isPending, onPlan }: ManualPlannerProps) {
  const [destination, setDestination] = useState<ChosenPlace>();
  const [stops, setStops] = useState<ChosenPlace[]>([]);
  const [addingStop, setAddingStop] = useState(false);
  const removeStop = (index: number) => setStops(stops.filter((_, i) => i !== index));

  return (
    <section aria-label="Choose the places yourself" className="space-y-4">
      {destination ? (
        <SelectedPlace
          title={destination.place.name}
          detail={destination.place.address}
          changeLabel="Change destination"
          onChange={() => setDestination(undefined)}
        />
      ) : (
        <PlaceSearch
          label="Destination"
          placeholder="Address or place name"
          near={start}
          onSelect={(place, _source, query) => setDestination({ place, label: toLabel(query) })}
        />
      )}

      {stops.map(({ label, place }, i) => (
        <div key={`${label}${i}`} className="border-t border-line pt-4">
          <SelectedPlace
            title={place.name}
            detail={place.address}
            actionText="Remove"
            changeLabel={`Remove stop: ${place.name}`}
            onChange={() => removeStop(i)}
          />
        </div>
      ))}

      {addingStop && (
        <PlaceSearch
          label="Stop on the way"
          placeholder="Such as gas station"
          near={start}
          onSelect={(place, _source, query) => {
            setStops([...stops, { place, label: toLabel(query) }]);
            setAddingStop(false);
          }}
        />
      )}

      <div className="flex flex-wrap gap-3">
        <Button
          disabled={!destination || !start || isPending}
          onClick={() =>
            destination &&
            onPlan({ destination: toChoice(destination), stops: stops.map(toChoice) })
          }
        >
          {isPending ? 'Planning…' : 'Plan trip'}
        </Button>
        {!addingStop && stops.length < MAX_STOPS - 1 && (
          <Button variant="secondary" onClick={() => setAddingStop(true)}>
            Add a stop
          </Button>
        )}
      </div>
    </section>
  );
}

const toLabel = (query: string) => query.slice(0, 60);
const toChoice = ({ label, place }: ChosenPlace) => ({ label, placeId: place.placeId });
