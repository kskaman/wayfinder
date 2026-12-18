/** Remembers the next stop, so reloading the page mid-trip does not start from the first one. */

const key = (tripId: string) => `wayfinder.next-stop.${tripId}`;

export const loadNextStop = (tripId: string) => Number(localStorage.getItem(key(tripId)) ?? 1);

export const saveNextStop = (tripId: string, number: number) =>
  localStorage.setItem(key(tripId), String(number));

export const clearNextStop = (tripId: string) => localStorage.removeItem(key(tripId));
