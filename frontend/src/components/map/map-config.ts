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
  /** Other routes that a tap on the map selects. */
  otherRoutes?: { id: number; path: Coordinates[] }[];
  onSelectRoute?: (id: number) => void;
  /** The driver's position. While it is set, the map follows it. */
  vehicle?: Coordinates;
  /** The part of the route already driven. */
  driven?: Coordinates[];
};

/** St. John's, Newfoundland: shown until a place is chosen. */
export const DEFAULT_CENTER: Coordinates = { lat: 47.5615, lng: -52.7126 };
export const FOLLOW_ZOOM = 15;
/** For moving the view to a new route or to the car, so the map glides instead of jumping. */
export const GLIDE_MS = 700;
/** After the driver moves the map by hand, it stays put for a while. */
export const FOLLOW_PAUSE_MS = 10_000;
/** A shorter move says more about GPS than about where the car is heading. */
export const MIN_HEADING_M = 5;

/** Room around the route. Pin names are to the right of their pins. */
export const FIT_PADDING_PX = { top: 48, bottom: 48, left: 40, right: 140 };
/** The parts of the map that are under the top bar, the sheet and the side panel. */
export const coveredPx = () =>
  window.matchMedia('(min-width: 64rem)').matches
    ? { top: 0, bottom: 0, left: 452, right: 0 }
    : { top: 60, bottom: 28, left: 0, right: 0 };

export const ROUTE_COLORS = {
  route: '#f05a00',
  /** Still to drive, so that orange shows how far the trip has come. */
  ahead: '#4a4a45',
  slow: '#ea1e1e',
  edge: '#ffffff',
  /** A route that could be chosen instead. */
  other: '#8f8f88',
};

export const PIN_CLASS = 'relative size-7';
export const pinDotClass = (kind: MapPoint['kind']) =>
  'grid size-full place-content-center rounded-full border-2 border-white text-xs font-bold text-white shadow-float ' +
  (kind === 'destination' ? 'bg-accent-strong' : 'bg-ink');
export const PIN_NAME_CLASS =
  'absolute top-1/2 left-full ml-1.5 max-w-36 -translate-y-1/2 truncate rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink shadow-float first-letter:uppercase';
export const DELAY_CLASS =
  'rounded-full bg-danger px-2.5 py-1 text-xs font-semibold text-white shadow-float';

export const VEHICLE_CLASS =
  'group z-10 grid size-9 place-content-center rounded-full bg-accent text-white ring-8 ring-accent/25';
/** A dot until the car has moved far enough to know where it is heading, then an arrow. */
export const VEHICLE_ICON =
  '<span class="size-3 rounded-full bg-white group-data-heading:hidden"></span>' +
  '<svg viewBox="0 0 24 24" class="hidden size-5 fill-current group-data-heading:block"><path d="M12 2 20 21 12 17 4 21Z"/></svg>';
