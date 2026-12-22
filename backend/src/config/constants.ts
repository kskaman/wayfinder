export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export const SESSION_COOKIE = 'wayfinder_session';
export const SESSION_TTL_MS = 30 * DAY_MS;

export const API_RATE_LIMIT = { windowMs: MINUTE_MS, limit: 120 };
/** Stricter, because every one of these requests can cost money at the maps provider. */
export const MAPS_RATE_LIMIT = { windowMs: MINUTE_MS, limit: 20 };

export const PLAN_RATE_LIMIT = { windowMs: MINUTE_MS, limit: 10 };

/** For one call to the model. After this the user chooses places by hand. */
export const AI_CALL_TIMEOUT_MS = 10_000;
/**
 * For the whole AI turn, lookups included. A trip with three stops needs three calls of about
 * 3.5 seconds each, which did not fit in 10 seconds.
 */
export const AI_TURN_TIMEOUT_MS = 15_000;
export const MAX_AI_ROUNDS = 4;
export const MAX_LOOKUPS_PER_TURN = 8;
export const MAX_REMEMBERED_TURNS = 6;
export const CONVERSATION_TTL_MS = 120 * MINUTE_MS;
export const MAX_CONVERSATIONS = 1_000;
/** Places that users found by hand. They are kept as long as a conversation. */
export const MAX_FOUND_PLACES = 5_000;

/** US dollars per million tokens, from Anthropic's price list in December 2026. */
export const AI_PRICES: Record<string, { input: number; cacheRead: number; output: number }> = {
  'claude-opus-5-5': { input: 4, cacheRead: 0.2, output: 20 },
  'claude-sonnet-5-5': { input: 2, cacheRead: 0.1, output: 10 },
  'claude-haiku-5-5': { input: 0.1, cacheRead: 0.01, output: 0.5 },
};
/** Storing text in the cache costs a little more than sending it normally. */
export const CACHE_WRITE_FACTOR = 1.25;

export const MAPS_TIMEOUT_MS = 5_000;
export const MAX_PLACE_RESULTS = 5;
/** The suggested route and the other roads to choose from. */
export const MAX_ROUTE_CHOICES = 3;
/** Providers charge for every from/to pair, so this caps what one plan can cost. */
export const MAX_TRAVEL_TIME_PAIRS = 25;
/**
 * TomTom's terms do not allow results to be stored. A trip starts right away, so its places are
 * kept only while they are needed to drive it: until it ends, and never longer than this.
 */
export const PLACES_TTL_MS = DAY_MS;
export const MAX_TRIPS_LISTED = 50;
