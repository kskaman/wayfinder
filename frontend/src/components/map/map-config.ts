import type { Coordinates, Route } from '@wayfinder/shared';
import type { Map } from 'maplibre-gl';
import type { DriveRoute } from '../../driving/route-progress';

export type MapPoint = {
  id: string;
  kind: 'start' | 'stop' | 'destination';
  /** Matches the number in the list of stops. */
  number?: number;
  title: string;
  location: Coordinates;
};

/** Where the car is. On the route, it moves along the road instead of straight ahead. */
export type Car = {
  location: Coordinates;
  route?: DriveRoute;
  alongM: number;
  isOnRoute: boolean;
  /** Clearly off the route while driving, as after a wrong turn. Not while parked at a stop. */
  isOffRoute: boolean;
};

export type MapContent = {
  points: MapPoint[];
  /** Where the user is, shown as a blue dot. */
  me?: { location: Coordinates; accuracyM?: number };
  /** The duration is needed only next to other routes, to compare them. */
  route?: Pick<Route, 'path' | 'traffic'> & { durationS?: number };
  /** Other routes that a tap on the map selects. */
  otherRoutes?: { id: number; path: Coordinates[]; durationS: number }[];
  onSelectRoute?: (id: number) => void;
  /** While it is set, the map follows it. */
  car?: Car;
};

/** St. John's, Newfoundland: shown until a place is chosen. */
export const DEFAULT_CENTER: Coordinates = { lat: 47.5615, lng: -52.7126 };
export const FOLLOW_ZOOM = 16;
export const FOLLOW_PITCH = 45;
export const ME_ZOOM = 15;
/** For moving the view to a new route or to the car, so the map glides instead of jumping. */
export const GLIDE_MS = 700;
/** After the driver moves the map by hand, it stays put for this long. */
export const FOLLOW_PAUSE_MS = 10_000;
/** A shorter move says more about GPS than about where the car is heading. */
export const MIN_HEADING_M = 5;

/** Room around the route. Pin names are to the right of their pins. */
export const FIT_PADDING_PX = { top: 48, bottom: 48, left: 40, right: 140 };
/** How much of the window the map shows above the sheet on a phone, in percent. */
export const MAP_SHARE = { small: 44, large: 82 };
/**
 * The parts of the map that are under the top bar, the sheet and the side panel. On a phone the
 * map itself never changes size: the sheet covers more or less of it.
 */
export function coveredPx(map: Map, isLarge: boolean) {
  if (window.matchMedia('(min-width: 64rem)').matches) {
    return { top: 0, bottom: 0, left: 452, right: 0 };
  }
  const hidden = isLarge ? 0 : 1 - MAP_SHARE.small / MAP_SHARE.large;
  const bottom = map.getContainer().clientHeight * hidden + 28;
  return { top: 60, bottom, left: 0, right: 0 };
}

export const prefersLessMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Too far to glide to, because the map on the way would still be loading. */
export function isFar(map: Map, location: Coordinates) {
  const { x, y } = map.project(location);
  const { clientWidth, clientHeight } = map.getContainer();
  return Math.hypot(x - clientWidth / 2, y - clientHeight / 2) > 2 * (clientWidth + clientHeight);
}

export const ROUTE_COLORS = {
  route: '#f05a00',
  /** Still to drive, so that orange shows how far the trip has come. */
  ahead: '#4a4a45',
  slow: '#ea1e1e',
  edge: '#ffffff',
  /** A route that could be chosen instead. */
  other: '#8f8f88',
  me: '#1a6dff',
};

export const PIN_CLASS = 'relative size-7';
export const pinDotClass = (kind: MapPoint['kind']) =>
  'grid size-full place-content-center rounded-full border-2 border-white text-xs font-bold text-white shadow-float ' +
  (kind === 'destination' ? 'bg-accent-strong' : 'bg-ink');
export const PIN_NAME_CLASS =
  'absolute top-1/2 left-full ml-1.5 max-w-36 -translate-y-1/2 truncate rounded-full bg-white px-2.5 py-1 text-xs font-medium text-ink shadow-float first-letter:uppercase';
export const DELAY_CLASS =
  'rounded-full bg-danger px-2.5 py-1 text-xs font-semibold text-white shadow-float';

/** Blue, because that means "you are here" on every map. The ring breathes to show it is live. */
export const ME_CLASS =
  "relative size-5 rounded-full border-3 border-white bg-me shadow-float before:absolute before:-inset-0.75 before:-z-10 before:rounded-full before:bg-me before:content-[''] motion-safe:animate-appear motion-safe:before:animate-breathe";

export const ROUTE_LABEL_CLASS =
  'rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums shadow-float';

export const CAR_CLASS =
  'group z-10 grid size-11 place-content-center rounded-full border-3 border-white bg-accent text-white shadow-float';
/** A dot until it is known where the car is heading, then an arrow. */
export const CAR_ICON =
  '<span class="size-3 rounded-full bg-white group-data-heading:hidden"></span>' +
  '<svg viewBox="0 0 24 24" class="hidden size-6 fill-current group-data-heading:block"><path d="M12 2.5 19.5 20 12 16.2 4.5 20Z"/></svg>';
