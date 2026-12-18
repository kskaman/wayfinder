import { lazy, Suspense } from 'react';
import { env } from '../../config/env';
import { useAppConfig } from '../../hooks/useAppConfig';
import { GoogleMap } from './GoogleMap';
import type { MapContent } from './map-config';
import { MapMessage } from './MapMessage';

// Loaded only when TomTom is in use, because its map library is large.
const TomTomMap = lazy(() => import('./TomTomMap'));

const MissingKey = ({ variable }: { variable: string }) => (
  <MapMessage title="The map needs a key">
    {`Add ${variable} to the .env file and restart. Search works without it.`}
  </MapMessage>
);

/** Draws the map that belongs to the provider the API is using. */
function ProviderMap(content: MapContent) {
  const config = useAppConfig();
  if (config.isPending) return null;
  if (config.isError) {
    return <MapMessage title="The map could not load">{config.error.message}</MapMessage>;
  }

  if (config.data.mapsProvider === 'tomtom') {
    return env.tomtomBrowserKey ? (
      <Suspense fallback={null}>
        <TomTomMap apiKey={env.tomtomBrowserKey} {...content} />
      </Suspense>
    ) : (
      <MissingKey variable="VITE_TOMTOM_BROWSER_KEY" />
    );
  }
  return env.googleMapsBrowserKey ? (
    <GoogleMap apiKey={env.googleMapsBrowserKey} {...content} />
  ) : (
    <MissingKey variable="VITE_GOOGLE_MAPS_BROWSER_KEY" />
  );
}

export const MapView = (content: MapContent) => (
  <section aria-label="Map" className="h-full">
    <ProviderMap {...content} />
  </section>
);
