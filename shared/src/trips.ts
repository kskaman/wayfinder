import { z } from 'zod';
import { coordinatesSchema, dataSourceSchema } from './common.js';

export const tripStatusSchema = z.enum(['confirmed', 'active', 'completed', 'cancelled']);
export type TripStatus = z.infer<typeof tripStatusSchema>;

export const stopKindSchema = z.enum(['origin', 'waypoint', 'destination']);
export type StopKind = z.infer<typeof stopKindSchema>;

export const tripStopSchema = z.object({
  position: z.number().int().nonnegative(),
  kind: stopKindSchema,
  /** What the user calls the stop, such as "gas" or "Avalon Mall". Addresses are not stored. */
  label: z.string(),
  placeId: z.string().nullable(),
  /** Place IDs only mean something to the provider that issued them. */
  placeSource: dataSourceSchema.nullable(),
  /** The driver was here and moved on. Never set on the destination, which ends the trip. */
  done: z.boolean(),
});
export type TripStop = z.infer<typeof tripStopSchema>;

export const tripSchema = z.object({
  id: z.uuid(),
  status: tripStatusSchema,
  arriveBy: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  stops: z.array(tripStopSchema),
});
export type Trip = z.infer<typeof tripSchema>;

/** Everything needed to drive a saved trip. */
export const tripDetailSchema = tripSchema.extend({
  stops: z.array(
    tripStopSchema.extend({
      /** null for the start, which is never stored, and once the place data has expired. */
      location: coordinatesSchema.nullable(),
      visitS: z.number().int().nonnegative(),
    }),
  ),
});
export type TripDetail = z.infer<typeof tripDetailSchema>;

export const updateTripRequestSchema = z.strictObject({
  status: z.enum(['active', 'completed', 'cancelled']),
});
export type UpdateTripRequest = z.infer<typeof updateTripRequestSchema>;

/** The first `stopsDone` stops after the start are done. A stop that is done stays done. */
export const saveProgressRequestSchema = z.strictObject({
  stopsDone: z.number().int().positive(),
});
export type SaveProgressRequest = z.infer<typeof saveProgressRequestSchema>;

export const tripListResponseSchema = z.object({ trips: z.array(tripSchema) });
export type TripListResponse = z.infer<typeof tripListResponseSchema>;

/** Names a plan the server already made. Places and times are never taken from the browser. */
export const saveTripRequestSchema = z.strictObject({
  conversationId: z.uuid(),
  planId: z.uuid(),
  /** Only needed when a check of the plan `needsAcceptance`. */
  acceptsUnconfirmed: z.boolean().optional(),
  /** Only needed when a change on the road `movesDeadlineLater`. */
  acceptsNewDeadline: z.boolean().optional(),
  /** The name of a place the user chose to start from. Without it, the street address is saved. */
  startLabel: z.string().trim().min(1).max(200).optional(),
});
export type SaveTripRequest = z.infer<typeof saveTripRequestSchema>;

/** The driver agreed to the deadline they have, so only they can make it later or drop it. */
export const movesDeadlineLater = (current: Date | string | null, next: Date | string | null) =>
  current !== null && (next === null || toMinute(next) > toMinute(current));

/** Deadlines are clock times, so the seconds do not count. */
const toMinute = (time: Date | string) => Math.floor(new Date(time).getTime() / 60_000);

export const tripParamsSchema = z.strictObject({ tripId: z.uuid() });
