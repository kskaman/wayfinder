import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const tripStatus = pgEnum('trip_status', ['confirmed', 'active', 'completed', 'cancelled']);
export const stopKind = pgEnum('stop_kind', ['origin', 'waypoint', 'destination']);
export const placeSource = pgEnum('place_source', ['tomtom', 'simulated']);
export const preferenceStrength = pgEnum('preference_strength', ['must', 'prefer']);
export const evaluationOutcome = pgEnum('evaluation_outcome', ['success', 'failure']);

/** Anonymous: no name, email or device details are collected. */
export const users = pgTable('users', {
  id: id(),
  createdAt: createdAt(),
});

const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: userId(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const trips = pgTable(
  'trips',
  {
    id: id(),
    userId: userId(),
    status: tripStatus('status').notNull(),
    arriveBy: timestamp('arrive_by', { withTimezone: true }),
    arriveByStrength: preferenceStrength('arrive_by_strength').notNull().default('must'),
    /** The longest detour the user accepts, so that a change while driving does not lose it. */
    maxDetourMinutes: integer('max_detour_minutes'),
    maxDetourStrength: preferenceStrength('max_detour_strength').notNull().default('must'),
    /** The plan this came from. Unique, so confirming a plan twice saves one trip. */
    planId: uuid('plan_id').unique(),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('trips_user_created_idx').on(t.userId, t.createdAt)],
);

/**
 * The label is what the user calls the stop, such as "gas". If they picked it from a list, it can
 * be the name of the place. The start's label is the name of its place, or its street address. The
 * start has no place ID or coordinates. The place ID and coordinates come from the maps provider,
 * and are removed when the trip ends or expires, whichever is first.
 */
export const tripStops = pgTable(
  'trip_stops',
  {
    id: id(),
    tripId: uuid('trip_id')
      .notNull()
      .references(() => trips.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    kind: stopKind('kind').notNull(),
    label: text('label').notNull(),
    placeId: text('place_id'),
    placeSource: placeSource('place_source'),
    /** How long the user plans to stay, to work out later arrival times. */
    visitS: integer('visit_s').notNull().default(0),
    /** What the user asked for, so that a change while driving does not lose it. */
    optional: boolean('optional').notNull().default(false),
    accessibleParking: preferenceStrength('accessible_parking'),
    /** The driver was here and moved on. It stays in the trip, and is never planned again. */
    done: boolean('done').notNull().default(false),
    lat: doublePrecision('lat'),
    lng: doublePrecision('lng'),
    coordinatesExpireAt: timestamp('coordinates_expire_at', { withTimezone: true }),
  },
  (t) => [
    unique('trip_stops_position_unique').on(t.tripId, t.position),
    check('trip_stops_position_valid', sql`${t.position} >= 0`),
    check('trip_stops_place_complete', sql`num_nonnulls(${t.placeId}, ${t.placeSource}) IN (0, 2)`),
    check(
      'trip_stops_coordinates_complete',
      sql`num_nonnulls(${t.lat}, ${t.lng}, ${t.coordinatesExpireAt}) IN (0, 3)`,
    ),
  ],
);

/** Long-term preferences the user stated outright. Nothing here is inferred. */
export const preferences = pgTable(
  'preferences',
  {
    id: id(),
    userId: userId(),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
    strength: preferenceStrength('strength').notNull().default('prefer'),
    createdAt: createdAt(),
  },
  (t) => [unique('preferences_user_key_unique').on(t.userId, t.key)],
);

/** One row per AI step. Holds measurements, never the user's text or location. */
export const evaluationEvents = pgTable(
  'evaluation_events',
  {
    id: id(),
    traceId: uuid('trace_id').notNull(),
    step: text('step').notNull(),
    outcome: evaluationOutcome('outcome').notNull(),
    model: text('model'),
    promptVersion: text('prompt_version'),
    latencyMs: integer('latency_ms').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    costUsd: numeric('cost_usd', { precision: 10, scale: 6 }),
    errorCode: text('error_code'),
    createdAt: createdAt(),
  },
  (t) => [index('evaluation_events_trace_idx').on(t.traceId)],
);
