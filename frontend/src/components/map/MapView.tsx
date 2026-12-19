import { lazy, Suspense } from 'react';
import { env } from '../../config/env';
import type { MapContent } from './map-config';
import { MapBoundary } from './MapBoundary';
import { MapMessage } from './MapMessage';

// Loaded on its own, because the map library is large.
const TomTomMap = lazy(() => import('./TomTomMap'));

export const MapView = (content: MapContent & { isLarge: boolean }) => (
  <section aria-label="Map" className="h-full">
    {env.tomtomBrowserKey ? (
      <MapBoundary>
        <Suspense fallback={null}>
          <TomTomMap apiKey={env.tomtomBrowserKey} {...content} />
        </Suspense>
      </MapBoundary>
    ) : (
      <MapMessage title="The map needs a key">
        Add VITE_TOMTOM_BROWSER_KEY to the .env file and restart. Everything else works without it.
      </MapMessage>
    )}
  </section>
);
