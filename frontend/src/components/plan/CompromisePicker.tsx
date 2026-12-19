import type { PlanOption } from '@wayfinder/shared';
import { formatTime } from '../../utils/format';
import { listBroken } from '../../utils/plan-text';

type CompromisePickerProps = {
  options: PlanOption[];
  selected: number;
  onSelect: (index: number) => void;
};

export const CompromisePicker = ({ options, selected, onSelect }: CompromisePickerProps) => (
  <fieldset className="space-y-2">
    <legend className="mb-3 text-xl font-semibold">Not everything fits. What matters least?</legend>
    {options.map(({ itinerary }, i) => (
      <label
        key={i}
        className="flex cursor-pointer gap-3 rounded-2xl border border-line px-4 py-3.5 transition-colors hover:border-ink/30 has-checked:border-ink has-checked:bg-soft"
      >
        <input
          type="radio"
          name="compromise"
          checked={selected === i}
          onChange={() => onSelect(i)}
          className="mt-1 size-4 accent-ink"
        />
        <span className="flex-1 font-semibold">{listBroken(itinerary).join('. ')}</span>
        <span className="text-muted tabular-nums">
          {formatTime(itinerary.stops.at(-1)!.arriveAt)}
        </span>
      </label>
    ))}
  </fieldset>
);
