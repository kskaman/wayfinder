import { env } from '../../config/env.js';
import { GoogleMapsProvider } from './google-maps-provider.js';
import type { MapsProvider } from './maps-provider.js';
import { SimulatedMapsProvider } from './simulated-maps-provider.js';
import { TomTomMapsProvider } from './tomtom-maps-provider.js';

/**
 * One provider serves the whole app at a time. There is no automatic switch between
 * them, because Google's terms do not allow its data and another map side by side.
 */
export function createMapsProvider(): MapsProvider {
  switch (env.MAPS_PROVIDER) {
    case 'google':
      return new GoogleMapsProvider(env.GOOGLE_MAPS_SERVER_KEY!);
    case 'tomtom':
      return new TomTomMapsProvider(env.TOMTOM_SERVER_KEY!);
    case 'simulated':
      return new SimulatedMapsProvider();
  }
}

export type { MapsProvider };
