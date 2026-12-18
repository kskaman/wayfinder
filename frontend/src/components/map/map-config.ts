import type { Coordinates, Route } from '@wayfinder/shared';

export type MapPoint = {
  id: string;
  kind: 'start' | 'stop' | 'destination';
  /** Matches the number in the list of stops. */
  number?: number;
  title: string;
  location: Coordinates;
};

export type MapContent = {
  points: MapPoint[];
  route?: Pick<Route, 'path' | 'traffic'>;
  /** The driver's position. While it is set, the map follows it. */
  vehicle?: Coordinates;
};

/** St. John's, Newfoundland: shown until a place is chosen. */
export const DEFAULT_CENTER: Coordinates = { lat: 47.5615, lng: -52.7126 };
export const FIT_PADDING_PX = 80;
export const FOLLOW_ZOOM = 15;
/** After the driver moves the map by hand, it stays put for a while. */
export const FOLLOW_PAUSE_MS = 10_000;
export const ROUTE_LINE = { color: '#00684a', slowColor: '#d1341f', width: 5 };

export const VEHICLE_CLASS = 'size-6 rounded-full border-4 border-white bg-vehicle shadow-lg';

export const pinClass = (kind: MapPoint['kind']) =>
  'grid size-8 place-content-center rounded-full border-2 border-white text-sm font-bold text-white shadow-md ' +
  (kind === 'start' ? 'bg-ink' : 'bg-sign');
