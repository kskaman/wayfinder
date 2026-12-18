import type { Coordinates } from '@wayfinder/shared';

export type MapPoint = {
  id: string;
  kind: 'start' | 'stop' | 'destination';
  /** Matches the number in the list of stops. */
  number?: number;
  title: string;
  location: Coordinates;
};

export type MapContent = { points: MapPoint[]; path?: Coordinates[] };

/** St. John's, Newfoundland: shown until a place is chosen. */
export const DEFAULT_CENTER: Coordinates = { lat: 47.5615, lng: -52.7126 };
export const FIT_PADDING_PX = 80;
export const ROUTE_LINE = { color: '#00684a', width: 5 };

/** One look for both maps. */
export const pinClass = (kind: MapPoint['kind']) =>
  'grid size-8 place-content-center rounded-full border-2 border-white text-sm font-bold text-white shadow-md ' +
  (kind === 'start' ? 'bg-ink' : 'bg-sign');
