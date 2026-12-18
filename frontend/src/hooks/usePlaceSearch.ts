import type { Coordinates } from '@wayfinder/shared';
import { useMutation } from '@tanstack/react-query';
import { searchPlaces } from '../services/place.service';

/** About 100 m: close enough to rank nearby places without sending an exact position. */
const roundToNeighbourhood = ({ lat, lng }: Coordinates): Coordinates => ({
  lat: Number(lat.toFixed(3)),
  lng: Number(lng.toFixed(3)),
});

/** A mutation, not a query, so a paid search only ever runs when the user submits one. */
export const usePlaceSearch = (near?: Coordinates) =>
  useMutation({
    mutationFn: (query: string) =>
      searchPlaces({ query, ...(near && { near: roundToNeighbourhood(near) }) }),
  });
