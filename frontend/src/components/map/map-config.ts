import type { Coordinates } from '@wayfinder/shared';

export type MapPoint = { id: 'start' | 'destination'; title: string; location: Coordinates };

/** St. John's, Newfoundland: shown until a place is chosen. */
export const DEFAULT_CENTER: Coordinates = { lat: 47.5615, lng: -52.7126 };
export const PIN_COLORS: Record<MapPoint['id'], string> = {
  start: '#14231d',
  destination: '#00684a',
};
export const FIT_PADDING_PX = 80;
