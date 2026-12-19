import { SIMULATED_SPEED } from '../../driving/position-sources';
import type { Start } from '../location/StartPoint';
import { PlaceSearch } from '../places/PlaceSearch';
import { Button } from '../ui/Button';

type SimulateDriveProps = {
  /** Without it, the user says where the simulated car starts. */
  start?: Start;
  onSimulate: (start: Start) => void;
};

/** For trying the trip at a desk, also without sharing a location. */
export const SimulateDrive = ({ start, onSimulate }: SimulateDriveProps) => (
  <section aria-labelledby="simulate-heading" className="space-y-3 border-t border-line pt-6">
    <h2 id="simulate-heading" className="text-lg font-semibold">
      Not driving now?
    </h2>
    <p className="text-sm text-muted">
      Watch a simulated car drive this route at {SIMULATED_SPEED} times normal speed.
    </p>
    {start ? (
      <Button variant="secondary" className="w-full" onClick={() => onSimulate(start)}>
        Simulate this drive
      </Button>
    ) : (
      <PlaceSearch
        label="Simulate it from"
        placeholder="Address or place name"
        onSelect={(place, source) =>
          onSimulate({ title: place.name, location: place.location, place, source })
        }
      />
    )}
  </section>
);
