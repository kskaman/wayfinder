import { z } from 'zod';
import { dataSourceSchema } from './common.js';

export const tripStatusSchema = z.enum(['draft', 'confirmed', 'active', 'completed', 'cancelled']);
export type TripStatus = z.infer<typeof tripStatusSchema>;

export const stopKindSchema = z.enum(['origin', 'waypoint', 'destination']);
export type StopKind = z.infer<typeof stopKindSchema>;

export const tripStopSchema = z.object({
  position: z.number().int().nonnegative(),
  kind: stopKindSchema,
  /** The user's own words, such as "gas". Provider names are not stored. */
  label: z.string(),
  placeId: z.string().nullable(),
  /** Place IDs only mean something to the provider that issued them. */
  placeSource: dataSourceSchema.nullable(),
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

export const tripListResponseSchema = z.object({ trips: z.array(tripSchema) });
export type TripListResponse = z.infer<typeof tripListResponseSchema>;

/** Names a plan the server already made. Places and times are never taken from the browser. */
export const saveTripRequestSchema = z.strictObject({
  conversationId: z.uuid(),
  planId: z.uuid(),
});
export type SaveTripRequest = z.infer<typeof saveTripRequestSchema>;

export const tripParamsSchema = z.strictObject({ tripId: z.uuid() });
