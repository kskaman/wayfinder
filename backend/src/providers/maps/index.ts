import { env } from '../../config/env.js';
import type { MapsProvider } from './maps-provider.js';
import { SimulatedMapsProvider } from './simulated-maps-provider.js';
import { TomTomMapsProvider } from './tomtom-maps-provider.js';

export const createMapsProvider = (): MapsProvider =>
  env.MAPS_PROVIDER === 'tomtom'
    ? new TomTomMapsProvider(env.TOMTOM_SERVER_KEY!)
    : new SimulatedMapsProvider();

export type { MapsProvider };
