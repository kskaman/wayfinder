import type { Coordinates, DataSource, Place } from '@wayfinder/shared';
import type { useGeolocation } from '../../hooks/useGeolocation';
import { SelectedPlace } from '../places/SelectedPlace';
import { SourceLabel } from '../places/SourceLabel';
import { StartPointPicker } from './StartPointPicker';

/** Without a `place`, it is the user's own location. */
export type Start = {
  title: string;
  location: Coordinates;
  accuracyM?: number;
  place?: Place;
  source?: DataSource;
};

type StartPointProps = {
  start?: Start;
  geolocation: ReturnType<typeof useGeolocation>;
  onSelectPlace: (place: Place, source: DataSource) => void;
  onClear: () => void;
};

export function StartPoint({ start, geolocation, onSelectPlace, onClear }: StartPointProps) {
  const { state, locate, reset } = geolocation;
  if (!start) {
    return (
      <StartPointPicker
        geolocation={state}
        onLocate={locate}
        onStopLocating={reset}
        onSelectPlace={onSelectPlace}
      />
    );
  }
  const accuracy =
    state.status === 'located' ? `Accurate to about ${Math.round(state.accuracyM)} m` : undefined;
  return (
    <>
      <SelectedPlace
        title={start.title}
        detail={start.place?.address ?? accuracy ?? 'Where you planned this trip from'}
        changeLabel="Change starting place"
        onChange={onClear}
      />
      {start.source && <SourceLabel source={start.source} />}
    </>
  );
}
