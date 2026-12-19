import type { DataSource, Place } from '@wayfinder/shared';
import { LocateFixed } from 'lucide-react';
import { useState } from 'react';
import type { GeolocationState } from '../../hooks/useGeolocation';
import { PlaceSearch } from '../places/PlaceSearch';
import { Button } from '../ui/Button';
import { Notice } from '../ui/Notice';

type FailureReason = Extract<GeolocationState, { status: 'failed' }>['reason'];

const FAILURE_TEXT: Record<FailureReason, string> = {
  denied:
    'Location access is blocked. Enter a starting place below, or allow location in your browser settings.',
  unavailable: 'Your device could not find its location. Enter a starting place below.',
  timeout: 'Finding your location took too long. Try again, or enter a starting place below.',
  unsupported: 'This browser cannot share your location. Enter a starting place below.',
};

type StartPointPickerProps = {
  geolocation: GeolocationState;
  onLocate: () => void;
  onStopLocating: () => void;
  onSelectPlace: (place: Place, source: DataSource) => void;
};

/** The app works fully without location access: typing a starting place is always possible. */
export function StartPointPicker(props: StartPointPickerProps) {
  const { geolocation, onLocate, onStopLocating, onSelectPlace } = props;
  const [typing, setTyping] = useState(false);
  const failed = geolocation.status === 'failed';
  const locating = geolocation.status === 'locating';

  return (
    <div className="space-y-3">
      <Button className="w-full" onClick={onLocate} disabled={locating}>
        <LocateFixed aria-hidden="true" />
        {locating ? 'Finding your location…' : 'Use my current location'}
      </Button>

      {failed && <Notice>{FAILURE_TEXT[geolocation.reason]}</Notice>}

      {typing || failed ? (
        <PlaceSearch
          label="Starting place"
          placeholder="Address or place name"
          onSelect={onSelectPlace}
        />
      ) : (
        <Button
          variant="link"
          onClick={() => {
            // A location found now would replace the search while the user is typing.
            onStopLocating();
            setTyping(true);
          }}
        >
          Enter a starting place instead
        </Button>
      )}
    </div>
  );
}
