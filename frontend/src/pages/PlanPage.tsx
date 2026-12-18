import type { DataSource, Place } from '@wayfinder/shared';
import { useMemo, useState } from 'react';
import { StartPointPicker } from '../components/location/StartPointPicker';
import type { MapPoint } from '../components/map/map-config';
import { MapView } from '../components/map/MapView';
import { PlaceSearch } from '../components/places/PlaceSearch';
import { SelectedPlace } from '../components/places/SelectedPlace';
import { SourceLabel } from '../components/places/SourceLabel';
import { useGeolocation } from '../hooks/useGeolocation';

type ChosenPlace = { place: Place; source: DataSource };

export function PlanPage() {
  const geolocation = useGeolocation();
  const [startPlace, setStartPlace] = useState<ChosenPlace>();
  const [destination, setDestination] = useState<ChosenPlace>();

  const located = geolocation.state.status === 'located' ? geolocation.state : undefined;
  const start = startPlace?.place.location ?? located?.coordinates;

  const points = useMemo(() => {
    const result: MapPoint[] = [];
    if (start) {
      result.push({ id: 'start', title: startPlace?.place.name ?? 'Your location', location: start });
    }
    if (destination) {
      const { name, location } = destination.place;
      result.push({ id: 'destination', title: name, location });
    }
    return result;
  }, [start, startPlace, destination]);

  const clearStart = () => {
    setStartPlace(undefined);
    geolocation.reset();
  };

  return (
    <main className="flex flex-1 flex-col lg:min-h-0 lg:flex-row">
      <div className="space-y-6 bg-panel p-4 sm:p-6 lg:w-105 lg:shrink-0 lg:overflow-y-auto">
        <h1 className="text-2xl font-bold">Where are you going?</h1>

        <section aria-labelledby="start-heading" className="space-y-3">
          <h2 id="start-heading" className="font-bold">
            Start
          </h2>
          {startPlace ? (
            <>
              <SelectedPlace
                title={startPlace.place.name}
                detail={startPlace.place.address}
                changeLabel="Change starting place"
                onChange={clearStart}
              />
              <SourceLabel source={startPlace.source} />
            </>
          ) : located ? (
            <SelectedPlace
              title="Your location"
              detail={`Accurate to about ${Math.round(located.accuracyM)} m`}
              changeLabel="Change starting place"
              onChange={clearStart}
            />
          ) : (
            <StartPointPicker
              geolocation={geolocation.state}
              onLocate={geolocation.locate}
              onSelectPlace={(place, source) => setStartPlace({ place, source })}
            />
          )}
        </section>

        <section aria-labelledby="destination-heading" className="space-y-3 border-t border-line pt-6">
          <h2 id="destination-heading" className="font-bold">
            Destination
          </h2>
          {destination ? (
            <>
              <SelectedPlace
                title={destination.place.name}
                detail={destination.place.address}
                changeLabel="Change destination"
                onChange={() => setDestination(undefined)}
              />
              <SourceLabel source={destination.source} />
            </>
          ) : (
            <PlaceSearch
              label="Search for a destination"
              placeholder="Address or place name"
              near={start}
              onSelect={(place, source) => setDestination({ place, source })}
            />
          )}
        </section>
      </div>

      <div className="min-h-80 flex-1">
        <MapView points={points} />
      </div>
    </main>
  );
}
