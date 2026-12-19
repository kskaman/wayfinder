import type { PlanOption } from '@wayfinder/shared';
import { Route } from 'lucide-react';
import { formatDistance, formatDuration } from '../../utils/format';
import { Eyebrow } from '../ui/Eyebrow';

type RoutePickerProps = {
  options: PlanOption[];
  selected: number;
  onSelect: (index: number) => void;
};

/** The same stops by different roads. The routes that are not selected are grey on the map. */
export function RoutePicker({ options, selected, onSelect }: RoutePickerProps) {
  return (
    <fieldset>
      <legend className="mb-3">
        <Eyebrow icon={Route}>Choose a route</Eyebrow>
      </legend>
      <div className="flex gap-2">
        {options.map(({ planId, itinerary }, i) => (
          <label
            key={planId}
            className="min-w-0 flex-1 cursor-pointer rounded-2xl border border-line px-3 py-2.5 transition-colors hover:border-ink/30 has-checked:border-ink has-checked:bg-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <input
              type="radio"
              name="route"
              checked={selected === i}
              onChange={() => onSelect(i)}
              className="sr-only"
            />
            <span className="block text-sm text-muted">{i === 0 ? 'Best' : `Route ${i + 1}`}</span>
            <span className="block font-semibold tabular-nums">
              {formatDuration(itinerary.drivingS)}
            </span>
            <span className="block text-sm text-muted tabular-nums">
              {formatDistance(itinerary.distanceM)}
            </span>
          </label>
        ))}
      </div>
      {selected > 0 && (
        <p className="mt-3 text-sm text-muted">
          Used when you start the trip from here. A trip that you open later takes the best route at
          that time.
        </p>
      )}
    </fieldset>
  );
}
