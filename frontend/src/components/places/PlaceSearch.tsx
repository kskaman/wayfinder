import type { Coordinates, DataSource, Place } from '@wayfinder/shared';
import { useId, useState } from 'react';
import { usePlaceSearch } from '../../hooks/usePlaceSearch';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';
import { SourceLabel } from './SourceLabel';

type PlaceSearchProps = {
  label: string;
  placeholder: string;
  near?: Coordinates;
  /** `query` is what the user typed to find the place. */
  onSelect: (place: Place, source: DataSource, query: string) => void;
};

const parkingText = (parking: Place['wheelchairAccessibleParking']) =>
  parking === null
    ? 'Accessible parking: not stated'
    : `Accessible parking: ${parking ? 'yes' : 'no'}`;

export function PlaceSearch({ label, placeholder, near, onSelect }: PlaceSearchProps) {
  const inputId = useId();
  const [query, setQuery] = useState('');
  const search = usePlaceSearch(near);
  const trimmed = query.trim();

  return (
    <div className="space-y-3">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          search.mutate(trimmed);
        }}
      >
        <label htmlFor={inputId} className="mb-2 block text-sm font-semibold">
          {label}
        </label>
        <div className="flex gap-2">
          <input
            id={inputId}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            maxLength={200}
            autoComplete="off"
            className="min-h-12 w-full min-w-0 rounded-full border border-transparent bg-soft px-5 outline-none focus:border-ink focus:bg-panel placeholder:text-muted"
          />
          <Button type="submit" disabled={trimmed.length < 2 || search.isPending}>
            {search.isPending ? 'Searching…' : 'Search'}
          </Button>
        </div>
      </form>

      {search.isError && <Notice tone="danger">{search.error.message}</Notice>}

      {search.isSuccess && search.data.places.length === 0 && (
        <p role="status" className="text-sm text-muted">
          No places found for “{search.variables}”. Try a street address or a more specific name.
        </p>
      )}

      {search.isSuccess && search.data.places.length > 0 && (
        <div className="space-y-2">
          <SourceLabel source={search.data.source} />
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {search.data.places.map((place) => (
              <li key={place.placeId}>
                <button
                  type="button"
                  onClick={() => onSelect(place, search.data.source, search.variables)}
                  className="w-full px-4 py-3 text-left -outline-offset-2! transition-colors hover:bg-soft"
                >
                  <span className="block font-semibold">{place.name}</span>
                  <span className="block text-sm text-muted">{place.address}</span>
                  <span className="block text-sm text-muted">
                    {parkingText(place.wheelchairAccessibleParking)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
