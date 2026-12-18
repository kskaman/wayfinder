const MINUTE_MS = 60_000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

export const SESSION_COOKIE = 'wayfinder_session';
export const SESSION_TTL_MS = 30 * DAY_MS;

export const API_RATE_LIMIT = { windowMs: MINUTE_MS, limit: 120 };
/** Stricter, because every one of these requests can cost money at the maps provider. */
export const MAPS_RATE_LIMIT = { windowMs: MINUTE_MS, limit: 20 };

export const MAPS_TIMEOUT_MS = 5_000;
export const MAX_PLACE_RESULTS = 5;
export const PLACE_SEARCH_RADIUS_M = 30_000;
/** Providers charge for every from/to pair, so this caps what one plan can cost. */
export const MAX_TRAVEL_TIME_PAIRS = 25;
export const MAX_TRIPS_LISTED = 50;
